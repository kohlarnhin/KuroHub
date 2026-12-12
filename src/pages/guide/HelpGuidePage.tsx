import React from "react";
import { BookOpen } from "lucide-react";

const UPDATE_STEPS = [
  {
    step: "STEP 01",
    title: "切回国服态，先更国服",
    desc: "大版本来临时，确认磁盘处于【国服 / WeGame 态】，只打开国服官方启动器正常更新完成。官方更新器会替换新版文件并安全断开旧硬链接。",
  },
  {
    step: "STEP 02",
    title: "首页一键跟上双渠道",
    desc: "国服更完后回到首页点「扫描差异」→「全部同步」：WeGame 0 流量硬链接跟上；国际服自动复用国服新版大 pak，只下少量差异包。",
  },
  {
    step: "STEP 03",
    title: "直接从首页启动游玩",
    desc: "日常游玩从首页点对应渠道即可自动 1–2 秒切态并唤起官方启动器，完整保留 WeGame 与 Google Play 活动渠道，零注入防封号。",
  },
];

const FAQ_ITEMS = [
  {
    q: "什么叫「切磁盘态」？",
    a: "国服与国际服共享硬盘上同一份 ~80+ GB 的大型 pak，唯独文件末尾几 KB 的索引标签不同。切态就是原地把这几 KB 换成目标服版本（耗时 1–2 秒、带 WAL 断电回滚）。国服官服与 WeGame 同属【国服 / WeGame 态】，互切无需切态。",
  },
  {
    q: "游戏内日常小热更有影响吗？",
    a: "基本无影响。游戏内小热更保存在各自独立的 Client\\Saved 缓存目录中，三服互不干扰；仅当极少数大包同步更新时，重新点一次同步即可增量补齐。",
  },
  {
    q: "防误触提醒",
    a: "处于【国际服 GP 态】时切勿在国服或 WeGame 启动器点击「修复 / 更新」；处于【国服态】时也勿在 Google Play 启动器点击「修复」。",
  },
  {
    q: "为什么国际服账号没有自动显示角色名和星声？",
    a: "国服 SDK 会把角色名与联觉等级写入本地日志，而国际服 SDK 出于海外隐私规范不落盘明文昵称与星声。你可以在「账号」页点击小铅笔为国际服账号设置备注名，抽卡记录与周期挑战打卡会自动同步显示该名称。",
  },
];

export default function HelpGuidePage() {
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-[28px] font-bold tracking-tight text-[#0E2240]">
          帮助与更新指南
        </h1>
        <p className="mt-0.5 text-[12.5px] text-[#5B7290]">
          以国服为唯一基准的标准大版本操作流程与防误触说明
        </p>
      </div>

      <section className="space-y-4 rounded-2xl border border-[#EAE6DF] bg-white p-6">
        <h2 className="flex items-center gap-2 text-[15px] font-bold text-[#1C1917]">
          <BookOpen className="h-4 w-4 text-[var(--accent)]" />
          大版本更新标准流程（国服优先）
        </h2>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {UPDATE_STEPS.map((c) => (
            <div
              key={c.step}
              className="rounded-2xl border border-[#EAE6DF] bg-white p-5"
            >
              <span className="inline-block rounded-md bg-[var(--accent-soft)] px-2 py-0.5 font-mono text-[11px] font-bold text-[var(--accent)]">
                {c.step}
              </span>
              <div className="mt-2.5 text-[14px] font-bold text-[#1C1917]">
                {c.title}
              </div>
              <p className="mt-2 text-[12.5px] leading-relaxed text-[#78716C]">
                {c.desc}
              </p>
            </div>
          ))}
        </div>
      </section>

      <section className="space-y-3 rounded-2xl border border-[#EAE6DF] bg-white p-6">
        <h2 className="text-[15px] font-bold text-[#1C1917]">常见问题速查</h2>
        <div className="divide-y divide-[#F5F3EF]">
          {FAQ_ITEMS.map((faq) => (
            <div key={faq.q} className="py-3.5 first:pt-1 last:pb-1">
              <div className="text-[13.5px] font-bold text-[#1C1917]">
                {faq.q}
              </div>
              <p className="mt-1.5 text-[12.5px] leading-relaxed text-[#78716C]">
                {faq.a}
              </p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
