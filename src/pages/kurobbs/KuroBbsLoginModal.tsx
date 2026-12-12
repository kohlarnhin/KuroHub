import React, { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  KeyRound,
  Loader2,
  ShieldCheck,
  Smartphone,
  X,
} from "lucide-react";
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

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0D2144]/35 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="kh-glass-card w-full max-w-[460px] rounded-[24px] p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="font-mono text-[10px] font-semibold tracking-[0.2em] text-[#6A88AC]">
              KUROBBS · MULTI-ACCOUNT LOGIN
            </div>
            <h2 className="mt-1 text-[20px] font-bold text-[#0E2240]">
              {reloginAccount
                ? `重新登录 · ${reloginAccount.remark || reloginAccount.user_name}`
                : "添加库街区账号"}
            </h2>
            <p className="mt-1 text-[12px] text-[#5B7290]">
              独立登录存储，不与鸣潮/战双本地账号耦合；凭据经 Windows DPAPI 加密存本机
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-[#6B819E] transition hover:bg-[#EAF4FF] hover:text-[#0F1F38]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* 登录方式切换 */}
        <div className="kh-light-pill mt-4 inline-flex w-full items-center rounded-full p-1 text-[12.5px]">
          <button
            type="button"
            onClick={() => {
              setMode("sms");
              setErrorText(null);
            }}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-full py-1.5 transition ${
              mode === "sms"
                ? "bg-gradient-to-r from-[#1D6FD6] to-[#34A4EE] font-semibold text-white shadow-sm"
                : "font-medium text-[#566C8A] hover:text-[#0F1F38]"
            }`}
          >
            <Smartphone className="h-3.5 w-3.5" />
            手机验证码登录
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("token");
              setErrorText(null);
            }}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-full py-1.5 transition ${
              mode === "token"
                ? "bg-gradient-to-r from-[#1D6FD6] to-[#34A4EE] font-semibold text-white shadow-sm"
                : "font-medium text-[#566C8A] hover:text-[#0F1F38]"
            }`}
          >
            <KeyRound className="h-3.5 w-3.5" />
            Token 导入（备选）
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          {mode === "sms" ? (
            <>
              <div>
                <label className="block text-[12px] font-semibold text-[#2E486B]">
                  库洛通行证手机号
                </label>
                <input
                  type="tel"
                  maxLength={11}
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value.replace(/\D/g, ""))}
                  placeholder="请输入 11 位手机号（支持多手机号分别添加）"
                  className="mt-1.5 w-full rounded-xl border border-[#C7E0F8] bg-white px-3.5 py-2.5 font-mono text-[13px] text-[#0F1F38] placeholder:font-sans placeholder:text-[#8DA2BD] outline-none transition focus:border-[#1F74DC] select-text"
                />
              </div>

              <div>
                <label className="block text-[12px] font-semibold text-[#2E486B]">
                  短信验证码
                </label>
                <div className="mt-1.5 flex items-center gap-2">
                  <input
                    type="text"
                    maxLength={8}
                    value={smsCode}
                    onChange={(e) => setSmsCode(e.target.value.trim())}
                    placeholder="输入 6 位短信验证码"
                    className="min-w-0 flex-1 rounded-xl border border-[#C7E0F8] bg-white px-3.5 py-2.5 font-mono text-[13px] text-[#0F1F38] placeholder:font-sans placeholder:text-[#8DA2BD] outline-none transition focus:border-[#1F74DC] select-text"
                  />
                  <button
                    type="button"
                    onClick={handleSendSms}
                    disabled={sendingSms || countdown > 0 || mobile.length !== 11}
                    className="shrink-0 rounded-xl border border-[#BCD9F6] bg-[#F1F8FF] px-3.5 py-2.5 text-[12.5px] font-semibold text-[#1B68C9] transition hover:border-[#1F74DC] hover:bg-[#E4F2FF] disabled:opacity-45"
                  >
                    {sendingSms ? (
                      <span className="inline-flex items-center gap-1">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        发送中
                      </span>
                    ) : countdown > 0 ? (
                      `${countdown}s 后重发`
                    ) : (
                      "获取验证码"
                    )}
                  </button>
                </div>
              </div>
            </>
          ) : (
            <div>
              <label className="block text-[12px] font-semibold text-[#2E486B]">
                库街区 Token
              </label>
              <textarea
                rows={3}
                value={manualToken}
                onChange={(e) => setManualToken(e.target.value)}
                placeholder="粘贴库街区请求头中的 token（eyJhbGci...）"
                className="mt-1.5 w-full resize-none rounded-xl border border-[#C7E0F8] bg-white px-3.5 py-2.5 font-mono text-[12px] text-[#0F1F38] placeholder:font-sans placeholder:text-[#8DA2BD] outline-none transition focus:border-[#1F74DC] select-text"
              />
            </div>
          )}

          <div>
            <label className="block text-[12px] font-semibold text-[#2E486B]">
              自定义备注（选填）
            </label>
            <input
              type="text"
              value={remark}
              onChange={(e) => setRemark(e.target.value)}
              placeholder="例如：鸣潮主号 / 战双专号（便于多手机号区分）"
              className="mt-1.5 w-full rounded-xl border border-[#C7E0F8] bg-white px-3.5 py-2 text-[12.5px] text-[#0F1F38] placeholder:text-[#8DA2BD] outline-none transition focus:border-[#1F74DC] select-text"
            />
          </div>

          {infoText && (
            <div className="rounded-xl border border-[#C6E1FA] bg-[#F1F8FF] px-3.5 py-2 text-[12px] text-[#1D63BD]">
              {infoText}
            </div>
          )}

          {errorText && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-[12px] text-rose-700">
              {errorText}
            </div>
          )}

          <div className="flex items-center justify-between pt-2">
            <span className="inline-flex items-center gap-1 text-[11px] text-[#7D94B2]">
              <ShieldCheck className="h-3.5 w-3.5 text-[#1F74DC]" />
              仅直连 api.kurobbs.com，不触碰游戏进程
            </span>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-[#CBE0F7] bg-white px-4 py-2 text-[12.5px] font-medium text-[#526784] transition hover:text-[#0F1F38]"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="kh-azure-btn inline-flex items-center gap-1.5 rounded-xl px-5 py-2 text-[12.5px] font-bold disabled:opacity-50"
              >
                {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                登录并识别角色
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
