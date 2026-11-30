// @vitest-environment jsdom
import React from 'react';
import {act, cleanup, fireEvent, render, screen, waitFor} from '@testing-library/react';
import {afterEach, beforeEach, expect, it, vi} from 'vitest';
import {WalletKeyExport} from './WalletKeyExport';

const mocks = vi.hoisted(() => ({
  jwt: 'jwt', did: 'did:privy:owner', authenticated: true,
  evm: vi.fn(), solana: vi.fn(), record: vi.fn(), refresh: vi.fn(),
}));
const wallets = [
  {type: 'wallet', chainType: 'solana', address: 'sol-owner', walletClientType: 'privy'},
  {type: 'wallet', chainType: 'ethereum', address: 'evm-owner', walletClientType: 'privy-v2'},
  {type: 'wallet', chainType: 'solana', address: 'external', walletClientType: 'phantom'},
];
vi.mock('@privy-io/react-auth', () => ({
  usePrivy: () => ({ready: true, authenticated: mocks.authenticated, user: {id: mocks.did, linkedAccounts: wallets}}),
  useExportWallet: () => ({exportWallet: mocks.evm}),
}));
vi.mock('@privy-io/react-auth/solana', () => ({useExportWallet: () => ({exportWallet: mocks.solana})}));
vi.mock('@/api/settings', () => ({recordKeyExport: mocks.record}));
vi.mock('@/session/storage', () => ({readSite: () => ({jwt: mocks.jwt})}));
const form = () => <WalletKeyExport jwt="jwt" privyDid="did:privy:owner" refresh={mocks.refresh} />;

beforeEach(() => {
  vi.resetAllMocks();
  mocks.jwt = 'jwt';
  mocks.did = 'did:privy:owner';
  mocks.authenticated = true;
  mocks.record.mockResolvedValue({});
});
afterEach(cleanup);

it.each(['solana', 'ethereum'])('exports only the selected %s wallet without treating modal exit as completion', async chain => {
  render(form());
  const address = chain === 'solana' ? 'sol-owner' : 'evm-owner';
  expect(screen.queryByRole('option', {name: /external/})).toBeNull();
  const button = screen.getByRole('button', {name: '导出私钥'}) as HTMLButtonElement;
  expect(button.disabled).toBe(true);
  fireEvent.change(screen.getByRole('combobox'), {target: {value: address}});
  fireEvent.click(button);
  await screen.findByText('Privy 导出窗口已关闭。');
  expect(mocks.record).toHaveBeenCalledTimes(1);
  expect(mocks.record).toHaveBeenCalledWith('jwt', chain, address, expect.any(String), 'KEY_EXPORT_EVENT_REQUESTED');
  expect(chain === 'solana' ? mocks.solana : mocks.evm).toHaveBeenCalledWith({address});
  expect(mocks.refresh).toHaveBeenCalledOnce();
});

it('requires an authenticated Privy user matching the verified SmartX account', () => {
  mocks.authenticated = false;
  const view = render(form());
  expect(screen.queryByRole('button', {name: '导出私钥'})).toBeNull();
  mocks.authenticated = true;
  mocks.did = 'did:privy:other';
  view.rerender(form());
  expect(screen.getByRole('link').getAttribute('href')).toBe('/login');
  expect(screen.queryByRole('combobox')).toBeNull();
});

it('does not open the SDK on double click or account switch during the ownership check', async () => {
  let release!: () => void;
  mocks.record.mockReturnValueOnce(new Promise<void>(resolve => { release = resolve; }));
  const view = render(form());
  fireEvent.change(screen.getByRole('combobox'), {target: {value: 'sol-owner'}});
  const button = screen.getByRole('button', {name: '导出私钥'});
  fireEvent.click(button);
  fireEvent.click(button);
  expect(mocks.record).toHaveBeenCalledTimes(1);
  mocks.did = 'did:privy:other';
  view.rerender(form());
  await act(async () => { release(); });
  expect(mocks.solana).not.toHaveBeenCalled();
  expect(mocks.record.mock.calls[1]).toEqual([...mocks.record.mock.calls[0].slice(0, 4), 'KEY_EXPORT_EVENT_CANCELLED']);
});

it.each([[{code: 'exited_auth_flow'}, 'KEY_EXPORT_EVENT_CANCELLED'], [new Error(), 'KEY_EXPORT_EVENT_FAILED']])(
  'records an explicit SDK rejection with the original operation ID', async (error, event) => {
    mocks.solana.mockRejectedValue(error);
    render(form());
    fireEvent.change(screen.getByRole('combobox'), {target: {value: 'sol-owner'}});
    fireEvent.click(screen.getByRole('button', {name: '导出私钥'}));
    await waitFor(() => expect(mocks.record).toHaveBeenCalledTimes(2));
    expect(mocks.record.mock.calls[1]).toEqual([...mocks.record.mock.calls[0].slice(0, 4), event]);
    expect(mocks.refresh).not.toHaveBeenCalled();
  },
);

it('keeps the wallet closed when the backend rejects the selected address', async () => {
  mocks.record.mockRejectedValue(new Error());
  render(form());
  fireEvent.change(screen.getByRole('combobox'), {target: {value: 'evm-owner'}});
  fireEvent.click(screen.getByRole('button', {name: '导出私钥'}));
  await screen.findByText(/无法登记/);
  expect(mocks.evm).not.toHaveBeenCalled();
});
