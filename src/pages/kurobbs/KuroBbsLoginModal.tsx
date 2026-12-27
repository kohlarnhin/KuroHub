import React, { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { KeyRound, Loader2, ShieldCheck, Smartphone, X } from "lucide-react";
import { PillButton, Segmented } from "../../components/ui/ios";
import type {
  KuroBbsAccountView,
  KuroBbsStateView,
  SmsSendResult,
} from "../../types";

interface GeetestCaptchaInstance {
  onReady: (cb: () => void) => GeetestCaptchaInstance;
  onSuccess: (cb: () => void) => GeetestCaptchaInstance;
  onError: (cb: (err: unknown) => void) => GeetestCaptchaInstance;
  onClose: (cb: () => void) => GeetestCaptchaInstance;
  showCaptcha: () => void;
  getValidate: () => Record<string, string> | false;
  destroy?: () => void;
}

declare global {
  interface Window {
    initGeetest4?: (
      config: {
        captchaId: string;
        product: string;
        language?: string;
      },
      callback: (captcha: GeetestCaptchaInstance) => void
    ) => void;
  }
}

let gt4LoaderPromise: Promise<void> | null = null;

function ensureGeetest4Loaded(): Promise<void> {
  if (typeof window !== "undefined" && typeof window.initGeetest4 === "function") {
    return Promise.resolve();
  }
  if (gt4LoaderPromise) return gt4LoaderPromise;
  gt4LoaderPromise = new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://static.geetest.com/v4/gt4.js";
    script.async = true;
    script.onload = () => {
      if (typeof window.initGeetest4 === "function") {
        resolve();
      } else {
        gt4LoaderPromise = null;
        reject(new Error("官方极验验证组件加载失败"));
      }
    };
    script.onerror = () => {
      gt4LoaderPromise = null;
      reject(new Error("无法连接极验验证服务，请检查网络或改用 Token 导入"));
    };
    document.head.appendChild(script);
  });
  return gt4LoaderPromise;
}

function runGeetestChallenge(captchaId: string): Promise<string> {
  return ensureGeetest4Loaded().then(
    () =>
      new Promise<string>((resolve, reject) => {
        if (!window.initGeetest4) {
          reject(new Error("极验组件未就绪"));
          return;
        }
        window.initGeetest4(
          {
            captchaId,
            product: "bind",
            language: "zho",
          },
          (captcha) => {
            let settled = false;
            captcha
              .onReady(() => {
                captcha.showCaptcha();
              })
              .onSuccess(() => {
                if (settled) return;
                settled = true;
                const val = captcha.getValidate();
                try {
                  captcha.destroy?.();
                } catch {
                  // ignore
                }
                if (!val) {
                  reject(new Error("人机验证结果无效，请重试"));
                } else {
                  resolve(JSON.stringify(val));
                }
              })
              .onClose(() => {
                if (settled) return;
                settled = true;
                try {
                  captcha.destroy?.();
                } catch {
                  // ignore
                }
                reject(new Error("已取消人机验证"));
              })
              .onError(() => {
                if (settled) return;
                settled = true;
                try {
                  captcha.destroy?.();
                } catch {
                  // ignore
                }
                reject(new Error("人机验证组件加载异常，请稍后重试"));
              });
          }
        );
      })
  );
}

interface KuroBbsLoginModalProps {
  open: boolean;
  reloginAccount?: KuroBbsAccountView | null;
  onClose: () => void;
  onSuccess: (nextState: KuroBbsStateView, msg: string) => void;
}

export default function KuroBbsLoginModal({
  open,
  reloginAccount,
  onClose,
  onSuccess,
}: KuroBbsLoginModalProps) {
  const [mode, setMode] = useState<"sms" | "token">("sms");
  const [mobile, setMobile] = useState("");
  const [smsCode, setSmsCode] = useState("");
  const [remark, setRemark] = useState("");
  const [manualToken, setManualToken] = useState("");

  const [sendingSms, setSendingSms] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const [infoText, setInfoText] = useState<string | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);

  const sessionDevRef = useRef<{ devCode: string; distinctId: string } | null>(
    null
  );

  useEffect(() => {
    if (!open) return;
    setMode("sms");
    setMobile("");
    setSmsCode("");
    setManualToken("");
    setRemark(reloginAccount?.remark || "");
    setInfoText(null);
    setErrorText(null);
    setSendingSms(false);
    setSubmitting(false);
    sessionDevRef.current = null;
  }, [open, reloginAccount]);

  useEffect(() => {
    if (countdown <= 0) return;
    const t = window.setTimeout(() => setCountdown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [countdown]);

  if (!open) return null;

  const handleSendSms = async () => {
    const clean = mobile.replace(/\D/g, "");
    if (clean.length !== 11) {
      setErrorText("请输入正确的 11 位中国大陆手机号");
      return;
    }
    setSendingSms(true);
    setErrorText(null);
    setInfoText(null);

    try {
      const first = await invoke<SmsSendResult>("kurobbs_send_sms", {
        mobile: clean,
        devCode: sessionDevRef.current?.devCode ?? null,
        distinctId: sessionDevRef.current?.distinctId ?? null,
        geeTestData: null,
      });

      sessionDevRef.current = {
        devCode: first.dev_code,
        distinctId: first.distinct_id,
      };

      if (first.status === "sent") {
        setCountdown(60);
        setInfoText(first.message);
        return;
      }

      if (first.status === "need_geetest") {
        setInfoText("请在弹出的官方极验窗口中完成滑块验证...");
        const gtJson = await runGeetestChallenge(first.captcha_id);
        const second = await invoke<SmsSendResult>("kurobbs_send_sms", {
          mobile: clean,
          devCode: first.dev_code,
          distinctId: first.distinct_id,
          geeTestData: gtJson,
        });
        if (second.status === "sent") {
          setCountdown(60);
          setInfoText(second.message);
        } else {
          setErrorText(second.message || "验证后未能发送短信，请重试");
        }
      }
    } catch (err) {
      setErrorText(String(err));
    } finally {
      setSendingSms(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorText(null);
    setInfoText(null);

    if (mode === "sms") {
      const cleanMobile = mobile.replace(/\D/g, "");
      const cleanCode = smsCode.trim();
      if (cleanMobile.length !== 11) {
        setErrorText("请输入正确的 11 位手机号");
        return;
      }
      if (cleanCode.length < 4) {
        setErrorText("请输入手机收到的短信验证码");
        return;
      }
      setSubmitting(true);
      try {
        const nextState = await invoke<KuroBbsStateView>("kurobbs_sms_login", {
          mobile: cleanMobile,
          smsCode: cleanCode,
          devCode: sessionDevRef.current?.devCode ?? null,
          distinctId: sessionDevRef.current?.distinctId ?? null,
          remark: remark.trim() || null,
        });
        onSuccess(
          nextState,
          reloginAccount
            ? "库街区登录态已刷新，角色与签到配置均已保留。"
            : "库街区账号登录成功，已自动识别该手机号绑定的鸣潮/战双角色。"
        );
        onClose();
      } catch (err) {
        setErrorText(String(err));
      } finally {
        setSubmitting(false);
      }
      return;
    }

    const tok = manualToken.trim();
    if (tok.length < 16) {
      setErrorText("请粘贴有效的库街区 Token");
      return;
    }
    setSubmitting(true);
    try {
      const nextState = await invoke<KuroBbsStateView>("kurobbs_token_login", {
        token: tok,
        remark: remark.trim() || null,
      });
      onSuccess(nextState, "库街区 Token 导入成功，已拉取绑定角色。");
      onClose();
    } catch (err) {
      setErrorText(String(err));
    } finally {
      setSubmitting(false);
    }
  };

  const fieldCls =
    "mt-1.5 w-full rounded-[14px] bg-[#F3F7FD] px-4 py-2.5 text-[14px] text-black outline-none placeholder:text-[#AEAEB2] focus:ring-2 focus:ring-[#007AFF]/30 select-text";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[440px] rounded-[28px] bg-white p-6 shadow-[0_24px_64px_rgba(0,0,0,0.18)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="truncate text-[17px] font-bold text-black">
              {reloginAccount
                ? `重新登录 · ${reloginAccount.remark || reloginAccount.user_name}`
                : "添加库街区账号"}
            </h2>
            <p className="mt-1 text-[13px] text-[#8E8E93]">
              独立存储，凭据加密保存在本机
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#EEF4FC] text-[#8E8E93] transition-colors hover:bg-[#E2ECFA] hover:text-black"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <Segmented
          className="mt-4 flex w-full [&>button]:flex-1"
          value={mode}
          onChange={(v) => {
            setMode(v);
            setErrorText(null);
          }}
          options={[
            {
              value: "sms",
              label: (
                <span className="inline-flex items-center gap-1.5">
                  <Smartphone className="h-3.5 w-3.5" />
                  验证码登录
                </span>
              ),
            },
            {
              value: "token",
              label: (
                <span className="inline-flex items-center gap-1.5">
                  <KeyRound className="h-3.5 w-3.5" />
                  Token 导入
                </span>
              ),
            },
          ]}
        />

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          {mode === "sms" ? (
            <>
              <div>
                <label className="block text-[13px] text-[#8E8E93]">手机号</label>
                <input
                  type="tel"
                  maxLength={11}
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value.replace(/\D/g, ""))}
                  placeholder="11 位库洛通行证手机号"
                  className={`${fieldCls} kh-num`}
                />
              </div>

              <div>
                <label className="block text-[13px] text-[#8E8E93]">短信验证码</label>
                <div className="mt-1.5 flex items-center gap-2">
                  <input
                    type="text"
                    maxLength={8}
                    value={smsCode}
                    onChange={(e) => setSmsCode(e.target.value.trim())}
                    placeholder="6 位验证码"
                    className={`${fieldCls} kh-num mt-0 min-w-0 flex-1`}
                  />
                  <PillButton
                    variant="tinted"
                    className="shrink-0 py-2.5"
                    onClick={handleSendSms}
                    disabled={sendingSms || countdown > 0 || mobile.length !== 11}
                    icon={sendingSms ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : undefined}
                  >
                    {sendingSms ? "发送中" : countdown > 0 ? `${countdown}s 后重发` : "获取验证码"}
                  </PillButton>
                </div>
              </div>
            </>
          ) : (
            <div>
              <label className="block text-[13px] text-[#8E8E93]">库街区 Token</label>
              <textarea
                rows={3}
                value={manualToken}
                onChange={(e) => setManualToken(e.target.value)}
                placeholder="粘贴请求头中的 token（eyJhbGci…）"
                className={`${fieldCls} resize-none font-mono text-[12.5px]`}
              />
            </div>
          )}

          <div>
            <label className="block text-[13px] text-[#8E8E93]">备注（选填）</label>
            <input
              type="text"
              value={remark}
              onChange={(e) => setRemark(e.target.value)}
              placeholder="如：鸣潮主号 / 战双专号"
              className={fieldCls}
            />
          </div>

          {infoText && (
            <div className="rounded-[14px] bg-[#E9F2FF] px-4 py-2.5 text-[13px] text-[#0A3D91]">
              {infoText}
            </div>
          )}

          {errorText && (
            <div className="rounded-[14px] bg-[#FFF0EE] px-4 py-2.5 text-[13px] text-[#D7372B]">
              {errorText}
            </div>
          )}

          <div className="flex items-center justify-between gap-3 pt-2">
            <span className="inline-flex min-w-0 items-center gap-1 truncate text-[12px] text-[#8E8E93]">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#34C759]" />
              仅直连 api.kurobbs.com
            </span>
            <div className="flex shrink-0 items-center gap-2">
              <PillButton variant="plain" onClick={onClose}>
                取消
              </PillButton>
              <PillButton
                type="submit"
                disabled={submitting}
                icon={submitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : undefined}
              >
                登录
              </PillButton>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
