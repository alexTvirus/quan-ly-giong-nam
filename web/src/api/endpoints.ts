import type { ChatUi, DashboardSettings } from '../shared/types';
import { api } from './client';
import type { AllocDto, BatchDto, StrainDto } from './mappers';

export type ChatReply = {
  conversation_id: string;
  kind: 'text' | 'question' | 'confirm' | 'result' | 'error';
  text: string;
  confirm?: { pending_id: string; title: string; rows: { label: string; value: string }[] };
  result?: { type: 'batch_created' | 'allocation_created' | 'batch_cancelled'; batch_code: string };
  ui?: ChatUi;
  links?: ChatUi[];
  changed: boolean;
};
export type ChatHistory = {
  conversation_id: string;
  messages: { role: 'user' | 'assistant'; content: string }[];
  pending: { pending_id: string; title: string; rows: { label: string; value: string }[] } | null;
};

export type StatItemDto = {
  bucket: 'AVAILABLE' | 'RESERVED' | 'SOLD'; batch_code: string; strain_id: number; strain_name: string; quantity: number;
  date: string; date_label: string; customer?: string; pickup_date?: string; readiness: string; ready_date: string | null; link: string;
};
export type StatsDto = {
  from: string | null; to: string | null; pickup_from?: string | null; pickup_to?: string | null; total_batches: number; total_planted: number; sold: number; reserved: number; stock: number;
  by_strain: { strain_id: number; strain_name: string; planted: number; sold: number; reserved: number; stock: number }[];
  items: StatItemDto[]; items_total: number; items_truncated: boolean;
};

export const backend = {
  stats: (q: Record<string, string | number | undefined>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(q)) if (v !== undefined && v !== '') p.set(k, String(v));
    return api<StatsDto>('GET', `/api/stats?${p}`);
  },
  strains: () => api<StrainDto[]>('GET', '/api/strains'),
  createStrain: (body: object) => api<StrainDto>('POST', '/api/strains', body),
  updateStrain: (id: number, body: object) => api<StrainDto>('PATCH', `/api/strains/${id}`, body),
  batches: () => api<BatchDto[]>('GET', '/api/batches'),
  allocations: () => api<AllocDto[]>('GET', '/api/allocations'),
  settings: () => api<DashboardSettings>('GET', '/api/settings'),
  saveSettings: (s: DashboardSettings) => api<DashboardSettings>('PUT', '/api/settings', s),

  createBatch: (body: object, idemKey: string) => api<BatchDto>('POST', '/api/batches', body, { 'idempotency-key': idemKey }),
  updateBatch: (code: string, body: object) => api<BatchDto>('PATCH', `/api/batches/${code}`, body),
  splitBatch: (code: string, body: object, idemKey: string) => api<AllocDto>('POST', `/api/batches/${code}/split`, body, { 'idempotency-key': idemKey }),
  cancelBatch: (code: string, reason: string) => api<BatchDto>('POST', `/api/batches/${code}/cancel`, { reason }),
  sellAllocation: (id: number) => api<AllocDto>('POST', `/api/allocations/${id}/sell`),
  cancelAllocation: (id: number) => api<AllocDto>('POST', `/api/allocations/${id}/cancel`),

  agentChat: (body: { conversation_id?: string; message?: string; confirm?: boolean }) => api<ChatReply>('POST', '/agent/chat', body),
  agentHistory: (id: string) => api<ChatHistory>('GET', `/agent/conversations/${id}`),
};
