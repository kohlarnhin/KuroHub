import React, { useEffect, useState } from "react";

interface ShorekeeperStageProps {
  /** 是否处于探索大厅（柔和展示当期 UP 官方海报立绘）；子页为极净冰雾水波画布 */
  prominent?: boolean;
  /** 按当期卡池/版本实时获取的官方高清宽屏主视觉图 URL */
  dynamicPosterUrl?: string;
}

/**
 * 浅色冰雾瓷白星海舞台：
 * - 底层：通透清朗的冰雾浅蓝白渐变（#F5FAFF -> #E6F3FE）+ 极淡同心水波纹（100% 呼应设计图）
 * - 探索大厅右侧：将当期 UP 角色官方 1080p 海报立绘柔和羽化融入浅色冰雾，左侧 100% 洁净高可读
 * - 其他页面：纯净冰雾水波画布，衬托悬浮纯白玻璃卡片，绝无杂乱干扰
 */
export default function ShorekeeperStage({
  prominent = true,
  dynamicPosterUrl,
}: ShorekeeperStageProps) {
  const [loadedUrl, setLoadedUrl] = useState<string>("");

  useEffect(() => {
    const clean = (dynamicPosterUrl || "").trim();
    if (!clean) {
      setLoadedUrl("");
      return;
    }
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (!cancelled) setLoadedUrl(clean);
    };
    img.onerror = () => {
      if (!cancelled) setLoadedUrl("");
    };
    img.src = clean;
    return () => {
      cancelled = true;
    };
  }, [dynamicPosterUrl]);

  return (
    <div
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden select-none"
      style={{
        background:
          "linear-gradient(135deg, #F4F9FF 0%, #EDF6FF 42%, #E1F0FE 78%, #ECF6FF 100%)",
      }}
      aria-hidden="true"
    >
      {/* 1. 柔和晨光天青色径向辉光 */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 68% 58% at 78% 24%, rgba(124, 198, 252, 0.24) 0%, rgba(124, 198, 252, 0) 70%), radial-gradient(ellipse 52% 48% at 12% 86%, rgba(164, 214, 255, 0.18) 0%, rgba(164, 214, 255, 0) 68%)",
        }}
      />

      {/* 2. 极细水波同心涟漪（还原参考图右上角淡雅水波意象） */}
      <svg
        className="absolute inset-0 h-full w-full opacity-55"
        preserveAspectRatio="xMidYMid slice"
        viewBox="0 0 1440 900"
        fill="none"
      >
        <ellipse
          cx="1120"
          cy="245"
          rx="135"
          ry="44"
          stroke="rgba(104, 174, 236, 0.28)"
          strokeWidth="1.2"
        />
        <ellipse
          cx="1120"
          cy="245"
          rx="235"
          ry="76"
          stroke="rgba(104, 174, 236, 0.2)"
          strokeWidth="1.1"
        />
        <ellipse
          cx="1120"
          cy="245"
          rx="360"
          ry="118"
          stroke="rgba(104, 174, 236, 0.14)"
          strokeWidth="1"
        />
        <ellipse
          cx="1120"
          cy="245"
          rx="510"
          ry="168"
          stroke="rgba(104, 174, 236, 0.09)"
          strokeWidth="1"
        />
        <circle
          cx="1120"
          cy="245"
          r="210"
          stroke="rgba(116, 182, 240, 0.14)"
          strokeWidth="1"
          strokeDasharray="4 10"
        />
      </svg>

      {/* 3. 探索大厅右侧：按当期卡池版本柔和融入官方 1080p 海报立绘（左白渐隐、底雾渐隐，自然融合） */}
      {prominent && loadedUrl && (
        <div
          className="absolute right-0 top-0 h-[76%] w-[72%] transition-opacity duration-700"
          style={{
            opacity: 0.78,
            maskImage:
              "radial-gradient(ellipse 74% 82% at 72% 38%, rgba(0,0,0,1) 20%, rgba(0,0,0,0.68) 56%, rgba(0,0,0,0.08) 84%, rgba(0,0,0,0) 100%)",
            WebkitMaskImage:
              "radial-gradient(ellipse 74% 82% at 72% 38%, rgba(0,0,0,1) 20%, rgba(0,0,0,0.68) 56%, rgba(0,0,0,0.08) 84%, rgba(0,0,0,0) 100%)",
          }}
        >
          <img
            src={loadedUrl}
            alt=""
            className="h-full w-full object-cover object-[66%_16%]"
            style={{ filter: "saturate(1.04) brightness(1.03)" }}
          />
          {/* 左侧与底侧冰白柔雾，彻底融合无硬边 */}
          <div
            className="absolute inset-0"
            style={{
              background:
                "linear-gradient(90deg, #F0F7FF 0%, rgba(240,247,255,0.65) 26%, rgba(240,247,255,0) 58%), linear-gradient(180deg, rgba(243,248,254,0.55) 0%, rgba(243,248,254,0) 20%, rgba(232,243,254,0) 62%, #E8F3FE 100%)",
            }}
          />
        </div>
      )}
    </div>
  );
}
