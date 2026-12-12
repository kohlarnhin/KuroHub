use crate::config::{self, auto_detect_defaults, load_config, AppConfig};
use crate::sync_engine::{analyze_sync_plan, inspect_environment};
use crate::tail_patch::{
    self, detect_real_disk_state, md5_file_full, md5_hex, switch_disk_state,
};
use crate::win_fs::{create_hardlink_replace, is_same_hardlink};
use std::fs;

#[test]
fn test_hardlink_and_tail_swap_roundtrip_and_safety() {
    let base = std::env::temp_dir().join(format!("ww_sync_test_{}", std::process::id()));
    let _ = fs::remove_dir_all(&base);
    let cn_dir = base.join("cn");
    let gp_dir = base.join("gp");
    let wg_dir = base.join("wegame");
    fs::create_dir_all(cn_dir.join("Client\\Content\\Paks")).unwrap();
    fs::create_dir_all(gp_dir.join("Client\\Content\\Paks")).unwrap();
    fs::create_dir_all(wg_dir.join("Client\\Content\\Paks")).unwrap();

    let mut cn_data = vec![0xABu8; 128 * 1024];
    let mut gp_data = cn_data.clone();
    let patch_offset = (128 * 1024 - 64) as u64;
    for i in 0..64 {
        cn_data[patch_offset as usize + i] = 0x11;
        gp_data[patch_offset as usize + i] = 0x99;
    }
    let cn_md5 = md5_hex(&cn_data);
    let gp_md5 = md5_hex(&gp_data);

    let rel = "Client/Content/Paks/mock.pak";
    let cn_file = cn_dir.join("Client\\Content\\Paks\\mock.pak");
    let gp_file = gp_dir.join("Client\\Content\\Paks\\mock.pak");
    let wg_file = wg_dir.join("Client\\Content\\Paks\\mock.pak");
    fs::write(&cn_file, &cn_data).unwrap();

    assert!(create_hardlink_replace(&cn_file, &wg_file).unwrap());
    assert!(create_hardlink_replace(&cn_file, &gp_file).unwrap());
    assert!(is_same_hardlink(&cn_file, &wg_file));
    assert!(is_same_hardlink(&cn_file, &gp_file));
    assert!(!create_hardlink_replace(&cn_file, &wg_file).unwrap());

    let cn_tail = cn_data[patch_offset as usize..].to_vec();
    let gp_tail = gp_data[patch_offset as usize..].to_vec();
    let backup_dir = config::tail_patch_dir();
    let had_existing = backup_dir.exists();
    if !had_existing {
        tail_patch::save_patch_store(
            "3.8.0",
            "uhd",
            vec![(
                rel.to_string(),
                cn_data.len() as u64,
                cn_md5.clone(),
                gp_md5.clone(),
                vec![tail_patch::RawPatchRange {
                    offset: patch_offset,
                    cn_bytes: cn_tail.clone(),
                    gp_bytes: gp_tail.clone(),
                }],
            )],
        )
        .unwrap();

        assert_eq!(
            detect_real_disk_state(Some(&cn_dir), Some(&gp_dir)).state,
            "cn"
        );

        let (patched, skipped) =
            switch_disk_state(&cn_dir, &gp_dir, "global", |_, _, _| {}).unwrap();
        assert_eq!(patched, 1);
        assert_eq!(skipped, 0);
        assert_eq!(md5_file_full(&gp_file).unwrap(), gp_md5);
        assert_eq!(
            detect_real_disk_state(Some(&cn_dir), Some(&gp_dir)).state,
            "global"
        );

        let (patched2, _) = switch_disk_state(&cn_dir, &gp_dir, "cn", |_, _, _| {}).unwrap();
        assert_eq!(patched2, 1);
        assert_eq!(md5_file_full(&cn_file).unwrap(), cn_md5);
        assert_eq!(md5_file_full(&wg_file).unwrap(), cn_md5);
        assert_eq!(
            detect_real_disk_state(Some(&cn_dir), Some(&gp_dir)).state,
            "cn"
        );

        fs::write(&cn_file, vec![0x55u8; 1024]).unwrap();
        let err = switch_disk_state(&cn_dir, &gp_dir, "global", |_, _, _| {});
        assert!(err.is_err());

        let _ = fs::remove_dir_all(&backup_dir);
    }

    let _ = fs::remove_dir_all(&base);
}

#[tokio::test]
async fn test_live_readonly_analyze_e_drive() {
    let mut cfg = AppConfig::default();
    auto_detect_defaults(&mut cfg);
    let env = inspect_environment(&cfg);
    assert!(env.cn_resolved.is_some());
    assert_eq!(env.gp_detected_app_id.as_deref(), Some("50009"));
    assert!(env.all_same_volume);

    let plan = analyze_sync_plan(&cfg).await.expect("live analyze failed");
    let gp = plan.gp.expect("gp plan should exist");
    assert!(!gp.version_mismatch);
    assert!(gp.tail_patch_files > 80);
    assert!(gp.saved_disk_bytes > 70 * 1073741824);
    assert!(gp.saved_download_bytes > 75 * 1073741824);
}

#[test]
fn test_gacha_merge_and_analysis() {
    use crate::gacha::{
        analyze_account, decrypt_client_log, merge_pool_records, parse_gacha_url, GachaAccountData,
        GachaRecord,
    };
    use std::collections::BTreeMap;

    let plain = b"[2026.12.12-17.00.00] https://aki-gm-resources-oversea.aki-game.net/aki/gacha/index.html#/record?svr_id=591d6427&player_id=900123456&lang=zh-Hans&record_id=abc123&resources_id=res999&svr_area=global";
    let mut enc = vec![0x01, 0x02, 0x03];
    for &b in plain {
        enc.push(b ^ if (b & 1) == 0 { 0xA5 } else { 0xEF });
    }
    assert_eq!(decrypt_client_log(&enc), plain);

    let parsed = parse_gacha_url(
        "https://aki-gm-resources-oversea.aki-game.net/aki/gacha/index.html#/record?svr_id=86d52186155b148b5c138ceb41be9650&player_id=700000001&lang=zh-Hans&record_id=mock_record_id&resources_id=res999&svr_area=global",
        "gp",
        "国际服 GP",
        "Client.log",
        "2026-12-12 17:00:00",
        1797066000,
    )
    .expect("should parse global gacha url");
    assert_eq!(parsed.region, "global");
    assert_eq!(parsed.uid, "700000001");
    assert_eq!(parsed.server_label, "国际服 · 亚服");

    let mk = |t: &str, id: i64, q: u32, name: &str| GachaRecord {
        card_pool_type: 1,
        resource_id: id,
        quality_level: q,
        resource_type: "角色".to_string(),
        name: name.to_string(),
        count: 1,
        time: t.to_string(),
    };
    let old = vec![
        mk("2026-01-01 10:00:00", 1001, 3, "三星武器"),
        mk("2026-06-01 10:00:00", 1503, 5, "维里奈"),
        mk("2026-06-01 10:00:00", 1002, 4, "四星角色"),
    ];
    let inc = vec![
        mk("2026-06-01 10:00:00", 1503, 5, "维里奈"),
        mk("2026-06-01 10:00:00", 1002, 4, "四星角色"),
        mk("2026-12-01 12:00:00", 1608, 5, "今汐"),
        mk("2026-12-01 12:00:00", 1003, 3, "垫抽1"),
    ];
    let (merged, added) = merge_pool_records(&old, &inc);
    assert_eq!(merged.len(), 5);
    assert_eq!(added, 2);

    let mut pools = BTreeMap::new();
    pools.insert(1, merged);
    let acc = GachaAccountData {
        account_key: "cn_100001".to_string(),
        uid: "100001".to_string(),
        region: "cn".to_string(),
        server_id: "76402e5b".to_string(),
        server_label: "国服".to_string(),
        alias: "主号".to_string(),
        source_channel: "cn".to_string(),
        last_updated: "2026-12-12 17:00:00".to_string(),
        pools,
    };
    let rep = analyze_account(&acc);
    assert_eq!(rep.total_pulls, 5);
    assert_eq!(rep.total_five_stars, 2);
    let p1 = &rep.pools[0];
    assert_eq!(p1.current_pity, 1);
    assert_eq!(p1.five_stars.len(), 2);
    assert_eq!(p1.five_stars[0].name, "今汐");
    assert_eq!(p1.five_stars[0].outcome, "up_guaranteed");
    assert_eq!(p1.five_stars[1].name, "维里奈");
    assert_eq!(p1.five_stars[1].outcome, "off_banner");
    assert_eq!(p1.won_5050_count, 0);
    assert_eq!(p1.total_5050_count, 1);
    assert_eq!(rep.overall_total_5050, 1);
    assert_eq!(rep.overall_won_5050, 0);
    assert!((rep.overall_avg_four_pity - 5.0).abs() < 0.01);

    let sum = crate::gacha::summarize_account(&acc);
    assert_eq!(sum.char_up_pity, 1);
    assert_eq!(sum.recent_five_stars.len(), 2);
    assert_eq!(sum.recent_five_stars[0].name, "今汐");
    assert_eq!(sum.recent_five_stars[0].pity, 2);

    let log_sample = r#"[2026.12.12-17.52.03][setRoleInfo] {"roleId":"100000001","roleName":"漂泊者测试","serverId":"76402e5b20be2c39f095a152090afddc","serverName":"鸣潮","roleLevel":"80","setBalanceLevelOne":"1680"}"#;
    let parsed_roles = crate::accounts::parse_set_role_info_from_text(
        log_sample,
        1797069123,
        "2026-12-12 17:52:03",
    );
    assert_eq!(parsed_roles.len(), 1);
    assert_eq!(parsed_roles[0].uid, "100000001");
    assert_eq!(parsed_roles[0].role_name, "漂泊者测试");
    assert_eq!(parsed_roles[0].role_level, Some(80));
    assert_eq!(parsed_roles[0].astrite_snapshot, Some(1680));
}

#[tokio::test]
async fn test_calendar_cycles_and_live_parse() {
    use crate::calendar::{
        compute_28d_cycle, fetch_official_calendar_snapshot, parse_cn_datetime,
        DEFAULT_TOWER_ANCHOR, DEFAULT_WHIWA_ANCHOR,
    };
    use chrono::{Local, NaiveDate, TimeZone};

    let sample_now = Local
        .from_local_datetime(
            &NaiveDate::from_ymd_opt(2026, 12, 12)
                .unwrap()
                .and_hms_opt(18, 33, 0)
                .unwrap(),
        )
        .single()
        .unwrap();
    let (_, t_end, t_key) = compute_28d_cycle("tower", DEFAULT_TOWER_ANCHOR, sample_now);
    let (_, w_end, w_key) = compute_28d_cycle("whiwa", DEFAULT_WHIWA_ANCHOR, sample_now);
    assert_eq!(t_key, "tower_2026-12-07");
    assert_eq!(w_key, "whiwa_2026-11-23");
    assert_eq!((t_end.timestamp() - sample_now.timestamp()) / 3600, 22 * 24 + 9);
    assert_eq!((w_end.timestamp() - sample_now.timestamp()) / 3600, 8 * 24 + 9);

    let dt = parse_cn_datetime("✦【终焉矩阵】结束时间：2026年12月22日03:59（UTC+8）").unwrap();
    assert_eq!(dt.format("%Y-%m-%d %H:%M").to_string(), "2026-12-22 03:59");

    let cfg = load_config();
    let snap = fetch_official_calendar_snapshot(&cfg)
        .await
        .expect("live official calendar fetch failed");
    assert!(!snap.banners.is_empty());
    assert!(!snap.events.is_empty());
    assert_eq!(snap.version.version_code, "3.8");
    assert!(snap.matrix.from_notice);
}

#[tokio::test]
async fn test_pgr_live_detect_and_wiki() {
    use crate::pgr::{fetch_pgr_wiki_snapshot, inspect_pgr_environment, scan_pgr_accounts};

    let mut cfg = AppConfig::default();
    auto_detect_defaults(&mut cfg);
    let env = inspect_pgr_environment(&cfg);
    println!("PGR ENV: {env:#?}");
    assert!(env.game_dir_resolved.is_some());
    assert!(env.executable_exists);

    let accs = scan_pgr_accounts();
    println!("PGR ACCOUNTS: {accs:#?}");
    assert!(!accs.is_empty());

    let snap = fetch_pgr_wiki_snapshot(&cfg)
        .await
        .expect("live pgr wiki fetch failed");
    println!(
        "PGR VERSION: {} ({} -> {}), banners={}, events={}, bosses={}, clash_buff={}",
        snap.version_title,
        snap.version_start,
        snap.version_end,
        snap.banners.len(),
        snap.events.len(),
        snap.ppc_bosses.len(),
        snap.clash_buff_title
    );
    assert!(!snap.version_title.is_empty());
    assert!(!snap.banners.is_empty());
    assert!(!snap.events.is_empty());
}
