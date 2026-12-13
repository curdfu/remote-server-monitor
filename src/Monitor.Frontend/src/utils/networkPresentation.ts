import type { AppTrafficSegmentDto, NetworkPeriodSummaryDto } from '../types/monitor';

export type TrafficDirection = 'total' | 'upload' | 'download';
export type TrafficScope = 'all' | 'wan' | 'lan' | 'loopback';

export interface NetworkFilters {
  from: string;
  to: string;
  topN: number;
  scope: TrafficScope;
  direction: TrafficDirection;
}

export const scopeLabels = { all: '全部网络', wan: 'WAN', lan: 'LAN', loopback: 'Loopback' };
export const directionLabels = { total: '总流量', upload: '上传', download: '下载' };
const hourMs = 60 * 60 * 1000;
const pad = (number: number) => String(number).padStart(2, '0');

export function presetRange(hours: number, now = Date.now()) {
  const end = Math.floor(now / 60_000) * 60_000;
  return { from: new Date(end - hours * hourMs).toISOString(), to: new Date(end).toISOString() };
}

export function toLocalInputValue(value: string) {
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export function createFilterSnapshot(filters: NetworkFilters): NetworkFilters | { error: string } {
  const from = Date.parse(filters.from);
  const to = Date.parse(filters.to);
  if (!Number.isFinite(from) || !Number.isFinite(to)) return { error: '请选择有效的开始时间和结束时间。' };
  if (to <= from) return { error: '结束时间必须晚于开始时间。' };
  if (to - from > 31 * 24 * hourMs) return { error: '时间范围不能超过 31 天。' };
  if (!Number.isInteger(filters.topN) || filters.topN < 1 || filters.topN > 100) {
    return { error: '排行数量必须是 1 ~ 100 之间的整数。' };
  }
  return { ...filters, from: new Date(from).toISOString(), to: new Date(to).toISOString() };
}

export function formatNetworkTime(value: string, full = false) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '--';
  const time = `${pad(date.getMonth() + 1)}/${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
  return full ? `${date.getFullYear()}/${time}:${pad(date.getSeconds())}` : time;
}

export function formatSegmentAxisTime(value: string, rangeFrom: string, rangeTo: string) {
  const date = new Date(value);
  const durationMs = Date.parse(rangeTo) - Date.parse(rangeFrom);
  if (!Number.isFinite(date.getTime()) || !Number.isFinite(durationMs) || durationMs <= 0) return '--';
  if (durationMs < 72 * hourMs) return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function byteReading(bytes: number | null | undefined) {
  if (bytes == null) return { value: '未统计', unit: '' };
  if (!Number.isFinite(bytes) || bytes < 0) return { value: '--', unit: '' };
  const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
  let index = 0;
  while (bytes >= 1024 && index < units.length - 1) {
    bytes /= 1024;
    index++;
  }
  return { value: bytes.toFixed(index === 0 ? 0 : index < 3 ? 1 : 2), unit: units[index] };
}

export function formatBytes(bytes: number | null | undefined) {
  const { value, unit } = byteReading(bytes);
  return unit ? `${value} ${unit}` : value;
}

export function formatRatioPercent(percent: number | null) {
  return percent == null ? '--' : `${percent.toFixed(1)}%`;
}

function ratioPercent(value: number | null, total: number | null) {
  return value != null && total != null && total > 0 ? value / total * 100 : null;
}

export function isDirectionIncluded(filter: TrafficDirection, direction: 'upload' | 'download') {
  return filter === 'total' || filter === direction;
}

// Dashboard app rows include both directions, even when only one determines the rank.
export function scopedTraffic(source: NetworkPeriodSummaryDto, scope: TrafficScope | 'other') {
  const key = scope === 'all' ? 'total' : scope;
  const upload = source[`${key}UploadBytes`];
  const download = source[`${key}DownloadBytes`];
  return { upload, download, total: upload == null || download == null ? null : upload + download };
}

export function rankingMetrics(app: NetworkPeriodSummaryDto, totals: NetworkPeriodSummaryDto | null, filters: NetworkFilters) {
  const traffic = scopedTraffic(app, filters.scope);
  const value = traffic[filters.direction];
  // Dashboard totals already reflect scope and still include ignored and non-Top-N apps.
  const denominator = totals ? scopedTraffic(totals, 'all')[filters.direction] : null;
  return { ...traffic, value, percent: ratioPercent(value, denominator) };
}

const distributionKeys = [
  ['wan', 'WAN', 'var(--signal)'],
  ['lan', 'LAN', 'var(--secondary)'],
  ['loopback', 'Loopback', 'var(--other)'],
  ['other', '其他', 'var(--rest)']
] as const;

export function networkDistribution(overview: NetworkPeriodSummaryDto, direction: TrafficDirection) {
  const total = scopedTraffic(overview, 'all')[direction];
  return distributionKeys.map(([scope, label, color]) => {
    const value = scopedTraffic(overview, scope)[direction];
    return { label, color, value, percent: ratioPercent(value, total) };
  });
}

// The segments endpoint filters out the other direction. Its placeholder zero isn't a measurement.
export function segmentReading(segment: AppTrafficSegmentDto, filters: NetworkFilters) {
  const traffic = scopedTraffic(segment, filters.scope);
  return {
    from: segment.from,
    to: segment.to,
    upload: isDirectionIncluded(filters.direction, 'upload') ? traffic.upload : null,
    download: isDirectionIncluded(filters.direction, 'download') ? traffic.download : null,
    value: traffic[filters.direction]
  };
}

export type SegmentReading = ReturnType<typeof segmentReading>;

export function segmentTotals(segments: SegmentReading[]) {
  function sum(direction: 'upload' | 'download') {
    let amount = 0;
    for (const segment of segments) {
      const bytes = segment[direction];
      if (bytes == null) return null;
      amount += bytes;
    }
    return segments.length ? amount : null;
  }
  const upload = sum('upload');
  const download = sum('download');
  return { upload, download, total: upload == null || download == null ? null : upload + download };
}
