'use client';

import {useExportWallet as useExportEvmWallet, usePrivy} from '@privy-io/react-auth';
import {useExportWallet as useExportSolanaWallet} from '@privy-io/react-auth/solana';
import Link from 'next/link';
import {useLayoutEffect, useRef, useState} from 'react';

import {recordKeyExport, type KeyExportEvent} from '@/api/settings';
import {Button} from '@/components/ui/button';
import {embeddedWalletAddresses} from '@/lib/privy-wallets';
import {readSite} from '@/session/storage';

type Props = {
  jwt: string;
  privyDid: string;
  refresh: () => void;
};

export function WalletKeyExport({jwt, privyDid, refresh}: Props) {
  const {ready, authenticated, user} = usePrivy();
  const {exportWallet: exportSolana} = useExportSolanaWallet();
  const {exportWallet: exportEvm} = useExportEvmWallet();
  const wallets = embeddedWalletAddresses(user?.linkedAccounts ?? []);
  const [choice, setChoice] = useState('');
  const wallet = wallets.length === 1 ? wallets[0] : wallets.find(w => w.address === choice);
  const matched = authenticated && !!privyDid && user?.id === privyDid;
  const version = useRef(0);
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  // 归属校验请求返回前，用户可能已退出、切换钱包，或离开页面。
  useLayoutEffect(() => {
    setNotice('');
    return () => { version.current++; };
  }, [jwt, ready, matched, user?.id, wallet?.address]);

  if (!ready) return <p role="status">正在连接 Privy…</p>;
  if (!matched) return <Link href="/login" className="underline">使用当前 SmartX 账号重新登录 Privy</Link>;
  if (!wallets.length) return <p>当前账号没有可导出的 Privy 托管钱包。</p>;

  async function openExport() {
    if (!wallet || !matched || lock.current || readSite()?.jwt !== jwt) return;
    lock.current = true;
    setBusy(true);
    setNotice('');
    const currentVersion = version.current;
    const current = () => currentVersion === version.current && readSite()?.jwt === jwt;
    try {
      const id = crypto.randomUUID();
      const record = (event: KeyExportEvent) =>
        recordKeyExport(jwt, wallet.chainType, wallet.address, id, event);
      await record('KEY_EXPORT_EVENT_REQUESTED');
      if (!current()) {
        await record('KEY_EXPORT_EVENT_CANCELLED');
        return;
      }
      try {
        const open = wallet.chainType === 'solana' ? exportSolana : exportEvm;
        await open({address: wallet.address});
      } catch (error) {
        const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
        const cancelled = code === 'exited_auth_flow' || code === 4001;
        await record(cancelled ? 'KEY_EXPORT_EVENT_CANCELLED' : 'KEY_EXPORT_EVENT_FAILED');
        if (current()) setNotice(cancelled ? '已取消导出。' : 'Privy 导出失败，请重试。');
        return;
      }
      if (current()) {
        setNotice('Privy 导出窗口已关闭。');
        refresh();
      }
    } catch {
      if (current()) setNotice('无法登记本次导出操作，请检查登录状态和网络。');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return <div className="space-y-3">
    <label className="block space-y-1 text-sm">
      <span>托管钱包</span>
      <select className="border-input bg-background block w-full rounded-lg border px-2 py-1.5 font-mono text-xs"
        value={wallet?.address ?? ''} disabled={busy} onChange={e => setChoice(e.target.value)}>
        {!wallet && <option value="">选择要导出的钱包</option>}
        {wallets.map(w => <option key={w.address} value={w.address}>
          {w.chainType === 'solana' ? 'Solana' : 'EVM'} · {w.address}
        </option>)}
      </select>
    </label>
    <Button type="button" size="sm" disabled={busy || !wallet} onClick={openExport}>导出私钥</Button>
    {notice && <p role="status" className="text-sm">{notice}</p>}
  </div>;
}
