'use client';

import React, {useEffect, useRef, useState} from 'react';
import Link from 'next/link';
import {Bell, Send} from 'lucide-react';
import {useSession, type SiteSession} from '@/session/storage';
import {ApiError} from '@/api/envelope';
import {previewManualPush, sendManualPush, type PushPlatform, type PushPreview, type PushReceipt} from '@/api/manual-push';

const groups = [
  [
    '交易与观点',
    [
      ['smart_money_buy', '聪明钱买入'],
      ['smart_money_sell', '聪明钱卖出'],
      ['friend_trade_buy', '好友买入'],
      ['friend_trade_sell', '好友卖出'],
      ['friend_opinion_published', '好友观点'],
    ],
  ],
  ['社交', [['new_followers', '新增关注']]],
  [
    '资金与订单',
    [
      ['deposit_completed', '充值到账'],
      ['transfer_received', '转账到账'],
      ['withdrawal_completed', '提现完成'],
      ['withdrawal_failed', '提现失败'],
      ['order_failed', '订单失败'],
      ['order_refunded', '订单退款'],
    ],
  ],
] as const;

const platformLabels = {android: 'Android', ios: 'iOS'} as const;
function statusText(status: string, platform: PushPlatform) {
  const messages: Record<string, string> = {
    recipient_unavailable: '接收账号不存在或不可用',
    preferences_off: '接收人已关闭这类推送',
    no_devices: '该账号没有可接收推送的 ' + platformLabels[platform] + ' 设备',
  };
  return messages[status] ?? '投递状态待核对';
}
const panel = 'rounded-xl border border-border bg-surface p-5 sm:p-6';
function errorText(err: unknown) {
  if (err instanceof ApiError) {
    if (err.code === 400400) return '当前账号没有测试发送权限';
    if (err.code === 100401) return '请核对用户 ID，或重新获取预览';
    if (err.code === 420000) return '操作频繁，请稍后重试';
    if (err.code === 400000) return '登录已过期，请重新登录';
  }
  return '请求未能确认，请检查网络或服务状态';
}

export function PushTestPanel() {
  const session = useSession();
  if (!session)
    return (
      <section className={panel}>
        <h1 className="text-2xl font-semibold">推送测试台</h1>
        <p className="mt-3 text-muted">登录 SmartX 后可使用当前账号进行手动推送测试。</p>
        <Link className="mt-4 inline-block text-accent underline" href="/login">
          登录 SmartX
        </Link>
      </section>
    );
  return <TestForm key={session.jwt} session={session} />;
}

function TestForm({session}: {session: SiteSession}) {
  const [recipient, setRecipient] = useState('');
  const [platform, setPlatform] = useState<PushPlatform>('android');
  const [code, setCode] = useState('friend_trade_buy');
  const [revision, refresh] = useState(0);
  const [preview, setPreview] = useState<PushPreview | null>(null);
  const [receipt, setReceipt] = useState<PushReceipt | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const identifier = recipient.trim();
  const valid = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,190}$/.test(identifier);
  const actor =
    session.user?.nickname || (session.user?.username ? '@' + session.user.username : '当前登录用户');
  function clear() {
    setReceipt(null);
    setPreview(null);
    setError('');
  }
  function reload() {
    clear();
    refresh((i) => i + 1);
  }

  useEffect(() => {
    if (!valid) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const result = await previewManualPush(session.jwt, identifier, code, platform, controller.signal);
        if (controller.signal.aborted) return;
        if (result.platform === platform) setPreview(result);
        else setError('服务端未确认所选平台，请重新获取预览');
      } catch (err) {
        if (!controller.signal.aborted) setError(errorText(err));
      }
    }, 250);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [session.jwt, identifier, code, platform, revision, valid]);

  async function send() {
    if (locked.current || receipt || preview?.status !== 'ready' || !preview.devices) return;
    locked.current = true;
    setBusy(true);
    setError('');
    try {
      setReceipt(await sendManualPush(session.jwt, identifier, code, preview.request_id, preview.platform));
    } catch (err) {
      setError(errorText(err));
      if (err instanceof ApiError && err.code === 100401) setPreview(null);
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  return (
    <div className="mx-auto max-w-6xl space-y-5 py-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-semibold tracking-tight">推送测试台</h1>
        <span className="text-sm text-muted">
          当前登录 <strong className="ml-1 text-foreground">{actor}</strong>
        </span>
      </div>
      <div className="grid items-start gap-5 lg:grid-cols-[1.35fr_1fr]">
        <section className={panel}>
          <label htmlFor="push-platform" className="block font-semibold">接收平台</label>
          <select
            id="push-platform"
            value={platform}
            disabled={busy}
            className="mt-2 mb-4 rounded-lg border border-border bg-background px-3 py-2 text-sm focus:outline-accent"
            onChange={(e) => {
              clear();
              setPlatform(e.target.value as PushPlatform);
            }}
          >
            <option value="android">Android</option>
            <option value="ios">iOS（iPhone）</option>
          </select>
          <label htmlFor="recipient-id" className="block font-semibold">
            接收用户 ID
          </label>
          <input
            id="recipient-id"
            value={recipient}
            disabled={busy}
            autoComplete="off"
            spellCheck={false}
            maxLength={191}
            placeholder="输入接收人的 SmartX identifier"
            className="mt-2 w-full rounded-lg border border-border bg-background px-3 py-3 font-mono text-sm focus:outline-accent"
            onChange={(e) => {
              const next = e.target.value;
              if (next.trim() !== identifier) clear();
              setRecipient(next);
            }}
          />
          <p aria-live="polite" className="mt-2 min-h-5 text-sm text-muted">
            {preview?.status === 'ready'
              ? '已匹配 ' + preview.devices + ' 台 ' + platformLabels[platform] + ' 设备'
              : preview
                ? statusText(preview.status, platform)
                : identifier && !valid
                  ? '请输入有效的 SmartX 用户 ID'
                  : valid && !error
                    ? '正在匹配设备…'
                    : ''}
          </p>
          <fieldset disabled={busy} className="mt-5 border-t border-border pt-5">
            <legend className="sr-only">通知类型</legend>
            <h2 className="font-semibold">通知类型</h2>
            {groups.map(([group, items]) => (
              <div key={group} className="mt-4">
                <div className="mb-2 text-xs font-medium text-muted">{group}</div>
                <div className="flex flex-wrap gap-2">
                  {items.map(([value, label]) => (
                    <label
                      key={value}
                      className={
                        'flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm ' +
                        (value === code
                          ? 'border-accent bg-accent/10'
                          : 'border-border hover:bg-surface-2')
                      }
                    >
                      <input
                        type="radio"
                        name="notification-code"
                        className="accent-accent"
                        checked={code === value}
                        onChange={() => {
                          clear();
                          setCode(value);
                        }}
                      />
                      {label}
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </fieldset>
          <button
            type="button"
            onClick={send}
            disabled={busy || !!receipt || preview?.status !== 'ready' || !preview.devices}
            className="mt-7 flex w-full items-center justify-center gap-2 rounded-lg bg-accent px-4 py-3 font-semibold text-white disabled:opacity-40"
          >
            <Send size={17} aria-hidden />
            {busy ? '正在提交…' : '发送这条通知'}
          </button>
          <div aria-live="polite" className="mt-3 text-sm">
            {error && <p className="text-rose-300">{error}</p>}
            {receipt && (
              <p>
                {receipt.status === 'submitted'
                  ? '服务商已受理 ' +
                    receipt.accepted +
                    ' 条，拒绝 ' +
                    receipt.rejected +
                    ' 条，待核对 ' +
                    receipt.unconfirmed +
                    ' 条'
                  : statusText(receipt.status, platform)}
              </p>
            )}
            {!!receipt?.message_ids?.length && (
              <div className="mt-2">
                <span>供应商消息 ID</span>
                <ul className="mt-1 space-y-1 break-all font-mono">
                  {receipt.message_ids.map((id, i) => <li key={i}>{id}</li>)}
                </ul>
              </div>
            )}
            {(receipt || error) && (
              <button
                type="button"
                disabled={busy}
                onClick={reload}
                className="mt-2 text-accent underline"
              >
                重新获取预览
              </button>
            )}
          </div>
        </section>
        <section className={panel}>
          <h2 className="font-semibold">{platformLabels[platform]} 通知预览</h2>
          <div
            className="mt-4 min-h-56 rounded-2xl border border-white/10 p-4 pt-10"
            style={{
              background:
                'radial-gradient(ellipse at 90% 100%,#7862a7,transparent 66%),linear-gradient(150deg,#202337,#3c3359 65%,#26223e)',
            }}
          >
            <div className="rounded-2xl bg-[#f0ebfb] p-4 text-[#262333] shadow-md">
              <div className="mb-3 flex items-center gap-2 text-xs font-semibold">
                <Bell size={14} />
                SmartX
              </div>
              {preview ? (
                <div className="flex items-center gap-3">
                  {preview.platform === 'ios' && preview.actor_avatar_url && (
                    <img
                      src={preview.actor_avatar_url}
                      width={42}
                      height={42}
                      className="size-10 rounded-full object-cover"
                      alt="人物头像"
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <strong className="block break-words">{preview.title}</strong>
                    <div className="mt-1 text-sm">{preview.body}</div>
                  </div>
                  {preview.platform === 'ios' && preview.large_icon && (
                    <img
                      src={preview.large_icon}
                      width={40}
                      height={40}
                      className="size-10 rounded-full object-cover"
                      alt="通知配图"
                    />
                  )}
                </div>
              ) : (
                <p className="text-sm">填写接收人后可预览所选通知。</p>
              )}
            </div>
          </div>
          {preview && (
            <div className="mt-5">
              <h3 className="font-semibold">本条默认数据</h3>
              <dl className="mt-2 divide-y divide-border">
                {preview.fields.map((field) => (
                  <div key={field.label} className="grid grid-cols-[6rem_1fr] gap-4 py-2.5 text-sm">
                    <dt className="text-muted">{field.label}</dt>
                    <dd className="break-words">{field.value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
          <p className="mt-4 text-xs leading-5 text-muted">
            {platform === 'android'
              ? 'Android 使用系统默认文字通知，仅展示标题和正文。'
              : 'iOS 按所选模板展示文案和可用配图。'}
            手机布局以客户端实际显示为准。
          </p>
        </section>
      </div>
    </div>
  );
}
