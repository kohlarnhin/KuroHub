import React from "react";
import { AlertTriangle } from "lucide-react";
import { Badge, PageHeader, TINT, TintWidget, Widget, type Tone } from "../../components/ui/ios";

const UPDATE_STEPS: { title: string; desc: string; tone: Tone }[] = [
  {
    title: "切回国服态，先更国服",
    desc: "大版本来临时，确认磁盘处于【国服 / WeGame 态】，只打开国服官方启动器更新。官方更新器会替换新文件并安全断开旧硬链接。",
    tone: "blue",
  },
  {
    title: "首页一键跟上双渠道",
    desc: "国服更完后回首页点「扫描差异」→「全部同步」：WeGame 0 流量硬链接跟上；国际服复用国服新版大 pak，只下少量差异包。",
    tone: "purple",
  },
  {
    title: "直接从首页启动",
    desc: "日常从首页点对应渠道，1–2 秒自动切态并唤起官方启动器，保留 WeGame 与 Google Play 活动渠道，零注入。",
    tone: "green",
  },
];

const FAQ_ITEMS = [
  {
    q: "什么叫「切磁盘态」？",
    a: "国服与国际服共享同一份 ~80+ GB 的大型 pak，只有文件末尾几 KB 的索引标签不同。切态就是原地把这几 KB 换成目标服版本（1–2 秒，带 WAL 断电回滚）。国服官服与 WeGame 同属【国服 / WeGame 态】，互切无需切态。",
  },
  {
    q: "游戏内日常小热更有影响吗？",
    a: "基本无影响。小热更保存在各自独立的 Client\\Saved 缓存目录，三服互不干扰；极少数大包同步更新时，重新点一次同步即可增量补齐。",
  },
  {
    q: "为什么国际服账号没显示角色名和星声？",
    a: "国服 SDK 会把角色名与联觉等级写入本地日志，国际服 SDK 出于隐私规范不落盘明文。可在「账号」页点小铅笔为国际服账号设置备注名，抽卡与周期打卡会同步显示。",
  },
];

const WARNING =
  "处于【国际服 GP 态】时，切勿在国服或 WeGame 启动器点「修复 / 更新」；处于【国服态】时，也勿在 Google Play 启动器点「修复」。";

export default function HelpGuidePage() {
  return (
    <div className="space-y-1">
      <PageHeader sub="以国服为基准" title="使用指南" />

      <div className="mb-2 px-2 text-[13px] font-semibold text-[#8E8E93]">大版本更新流程</div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {UPDATE_STEPS.map((c, i) => {
          const t = TINT[c.tone];
          return (
            <Widget key={c.title} className="!p-5">
              <div className="flex items-center gap-3">
                <span
                  className="kh-num flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[16px] font-extrabold"
                  style={{ background: t.bg, color: t.label }}
                >
                  {i + 1}
                </span>
                <span className="min-w-0 text-[16px] font-bold leading-snug text-black">{c.title}</span>
              </div>
              <p className="mt-3 text-[13px] leading-relaxed text-[#6B6B70]">{c.desc}</p>
            </Widget>
          );
        })}
      </div>

      <div className="grid grid-cols-1 items-start gap-4 pt-4 lg:grid-cols-[minmax(0,1fr)_360px]">
        <section>
          <div className="mb-2 px-2 text-[13px] font-semibold text-[#8E8E93]">常见问题</div>
          <Widget className="!px-5 !py-1">
            <div className="divide-y divide-[#F0F0F3]">
              {FAQ_ITEMS.map((faq) => (
                <div key={faq.q} className="py-4">
                  <div className="text-[15px] font-semibold text-black">{faq.q}</div>
                  <p className="mt-1.5 text-[13px] leading-relaxed text-[#6B6B70]">{faq.a}</p>
                </div>
              ))}
            </div>
          </Widget>
        </section>

        <section>
          <div className="mb-2 px-2 text-[13px] font-semibold text-[#8E8E93]">防误触</div>
          <TintWidget tone="red" className="!p-5">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-[18px] w-[18px]" style={{ color: TINT.red.label }} />
              <Badge tone="red" solid>
                务必注意
              </Badge>
            </div>
            <p className="mt-3 text-[13.5px] font-medium leading-relaxed" style={{ color: TINT.red.ink }}>
              {WARNING}
            </p>
          </TintWidget>
        </section>
      </div>
    </div>
  );
}
