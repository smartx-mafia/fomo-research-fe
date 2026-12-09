// @vitest-environment jsdom
import React from 'react';
import {cleanup, fireEvent, render, screen, waitFor} from '@testing-library/react';
import {afterEach, expect, it, vi} from 'vitest';
import {PushTestPanel} from './PushTestPanel';

const api = vi.hoisted(() => ({preview: vi.fn(), send: vi.fn()}));
vi.mock('@/api/manual-push', () => ({previewManualPush: api.preview, sendManualPush: api.send}));
vi.mock('@/session/storage', () => ({
  useSession: () => ({jwt: 'session', user: {identifier: 'me', nickname: 'Luna'}}),
}));
afterEach(cleanup);
it('切换类型只读取预览，一次点击只提交一条', async () => {
  api.preview.mockResolvedValue({
    request_id: 'preview-id',
    devices: 1,
    status: 'ready',
    fields: [],
    title: 'Luna 买入 SOL',
    body: '测试内容',
    actor_avatar_url: '',
    large_icon: '',
  });
  api.send.mockResolvedValue({
    accepted: 1,
    rejected: 0,
    unconfirmed: 0,
    status: 'submitted',
    message_ids: ['123'],
  });
  render(<PushTestPanel />);
  expect(screen.getAllByRole('radio')).toHaveLength(12);
  fireEvent.change(screen.getByLabelText('接收用户 ID'), {target: {value: 'test-recipient'}});
  fireEvent.click(screen.getByRole('radio', {name: '好友观点'}));
  const send = screen.getByRole('button', {name: '发送这条通知'});
  await waitFor(() => expect((send as HTMLButtonElement).disabled).toBe(false));
  expect(api.send).not.toHaveBeenCalled();
  fireEvent.click(send);
  await waitFor(() => expect(api.send).toHaveBeenCalledTimes(1));
  expect(api.send).toHaveBeenCalledWith(
    'session',
    'test-recipient',
    'friend_opinion_published',
    'preview-id',
  );
});
