import {call} from './envelope';

export type PushPlatform = 'android' | 'ios';
export type PushPreview = {
  platform: PushPlatform;
  request_id: string;
  devices: number;
  status: string;
  fields: {label: string; value: string}[];
  title: string;
  body: string;
  actor_avatar_url: string;
  large_icon: string;
};
export type PushReceipt = {
  accepted: number;
  rejected: number;
  unconfirmed: number;
  status: string;
  message_ids: string[];
};
export async function previewManualPush(
  bearer: string,
  recipient: string,
  code: string,
  platform: PushPlatform,
  signal: AbortSignal,
) {
  const reply = await call<PushPreview>('/notification/test/preview', {
    method: 'POST',
    bearer,
    signal,
    body: {recipient_identifier: recipient, code, platform},
  });
  return reply.data;
}
export async function sendManualPush(
  bearer: string,
  recipient: string,
  code: string,
  requestID: string,
  platform: PushPlatform,
) {
  const reply = await call<PushReceipt>('/notification/test/send', {
    method: 'POST',
    bearer,
    body: {recipient_identifier: recipient, code, platform, request_id: requestID},
  });
  return reply.data;
}
