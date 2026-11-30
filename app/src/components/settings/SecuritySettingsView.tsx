'use client';

import {useCallback, useEffect, useState} from 'react';

import {getUserInfo, type UserInfo} from '@/api/auth';
import {ApiError} from '@/api/envelope';
import {
  getSecuritySettings,
  setAuthenticator,
  setFaceId,
  setFaceIdExportKey,
  setFaceIdOpenApp,
  setFaceIdWithdraw,
  type SecuritySettings,
} from '@/api/settings';
import {ErrorPanel} from '@/components/ErrorPanel';
import {LoginGate} from '@/components/settings/LoginGate';
import {WalletKeyExport} from '@/components/settings/WalletKeyExport';
import {missingConfig} from '@/config';
import {SettingsNav} from '@/components/settings/SettingsNav';
import {ToggleRow} from '@/components/settings/ToggleRow';
import {Card, CardContent, CardHeader, CardTitle} from '@/components/ui/card';
import {useSession} from '@/session/storage';

export function SecuritySettingsView() {
  const jwt = useSession()?.jwt;
  return jwt ? <AccountSecuritySettings key={jwt} jwt={jwt} /> : <LoginGate />;
}

function AccountSecuritySettings({jwt}: {jwt: string}) {
  const [settings, setSettings] = useState<SecuritySettings | null>(null);
  const [profile, setProfile] = useState<UserInfo | null>(null);
  const [err, setErr] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [sec, info] = await Promise.all([getSecuritySettings(jwt), getUserInfo(jwt)]);
      setSettings(sec.data);
      setProfile(info.data);
      setErr(null);
    } catch (e) {
      setErr(e as ApiError);
    }
  }, [jwt]);

  useEffect(() => {
    void load();
  }, [load]);

  /** 乐观更新 + POST，回包整页覆盖；失败回滚到旧值。 */
  const toggle = (
    key: 'face_id' | 'authenticator' | 'face_id_withdraw' | 'face_id_export_key' | 'face_id_open_app',
    fn: (bearer: string, enabled: boolean) => Promise<{data: SecuritySettings}>,
  ) => {
    if (!settings) return;
    const prev = settings;
    const next = {...settings, [key]: !settings[key]};
    setSettings(next);
    setBusy(true);
    void fn(jwt, !!next[key])
      .then((res) => setSettings(res.data))
      .catch((e: unknown) => {
        setSettings(prev);
        setErr(e as ApiError);
      })
      .finally(() => setBusy(false));
  };

  const ke = settings?.key_export;

  return (
    <div className="space-y-4">
      <SettingsNav active="/settings/security" />
      <header className="space-y-1">
        <h1 className="text-xl font-semibold tracking-tight">Security</h1>
        <p className="text-muted-foreground text-sm">
          设备验证偏好会同步到移动端。
        </p>
      </header>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">账号与验证</CardTitle>
        </CardHeader>
        <CardContent className="divide-y divide-border">
          <div className="flex items-center justify-between gap-4 py-2.5 text-sm">
            <span>Present（登录邮箱）</span>
            <code className="font-mono text-xs break-all">{profile?.email || '(未提供)'}</code>
          </div>
          <ToggleRow
            label="Face ID"
            desc="总开关（默认关）。关着时下面三项仍可独立设置，服务端不联动。"
            checked={!!settings?.face_id}
            disabled={busy || !settings}
            onToggle={() => toggle('face_id', setFaceId)}
          />
          <ToggleRow
            label="Authenticator"
            desc="状态位；TOTP 校验流程本期不在本域。"
            checked={!!settings?.authenticator}
            disabled={busy || !settings}
            onToggle={() => toggle('authenticator', setAuthenticator)}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">移动端 Face ID 验证</CardTitle>
        </CardHeader>
        <CardContent className="divide-y divide-border">
          <ToggleRow
            label="Withdrawing funds"
            checked={!!settings?.face_id_withdraw}
            disabled={busy || !settings}
            onToggle={() => toggle('face_id_withdraw', setFaceIdWithdraw)}
          />
          <ToggleRow
            label="Exporting key"
            checked={!!settings?.face_id_export_key}
            disabled={busy || !settings}
            onToggle={() => toggle('face_id_export_key', setFaceIdExportKey)}
          />
          <ToggleRow
            label="Opening app"
            checked={!!settings?.face_id_open_app}
            disabled={busy || !settings}
            onToggle={() => toggle('face_id_open_app', setFaceIdOpenApp)}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">导出托管钱包私钥</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {missingConfig().length ? <p>当前环境未配置 Privy。</p> : profile && (
            <WalletKeyExport jwt={jwt} privyDid={profile.privy_did ?? ''} refresh={load} />
          )}
          {ke && <div className="text-muted-foreground space-y-1 text-xs">
            <p>Privy 已确认导出 {ke.provider_count ?? 0} 次
              {ke.provider_last_at && <> · 最近一次 {new Date(Number(ke.provider_last_at) * 1000).toLocaleString()}</>}
            </p>
            {!!ke.count && <p>客户端完成记录 {ke.count} 次
              {ke.last_at && <> · 最近一次 {new Date(Number(ke.last_at) * 1000).toLocaleString()}</>}
            </p>}
          </div>}
        </CardContent>
      </Card>

      {err && <ErrorPanel err={err} />}
    </div>
  );
}

