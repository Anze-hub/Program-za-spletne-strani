'use client';

import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

const axis = { stroke: '#5c6a8a', fontSize: 11, tickLine: false, axisLine: false } as const;
const tooltipStyle = {
  contentStyle: { background: '#0f1422', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 8, fontSize: 12, color: '#e3e8f2' },
  labelStyle: { color: '#b9c2d6' },
  cursor: { fill: 'rgba(255,255,255,0.03)' },
};

export function LeadQualityChart({ data }: { data: Array<{ bucket: string; count: number }> }) {
  const colors = ['#38bdf8', '#22d3ee', '#facc15', '#fb923c', '#f43f5e'];
  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart data={data} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke="rgba(255,255,255,0.05)" />
        <XAxis dataKey="bucket" {...axis} />
        <YAxis allowDecimals={false} {...axis} />
        <Tooltip {...tooltipStyle} formatter={(v: number) => [v, 'Leads']} />
        <Bar dataKey="count" radius={[6, 6, 0, 0]} maxBarSize={44} animationDuration={500}>
          {data.map((_, i) => (
            <Cell key={i} fill={colors[Math.min(i, colors.length - 1)]} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

export function ActivityChart({ data }: { data: Array<{ day: string; discovered: number; checked: number }> }) {
  return (
    <ResponsiveContainer width="100%" height={220}>
      <AreaChart data={data} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
        <defs>
          <linearGradient id="gDisc" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#818cf8" stopOpacity={0.45} />
            <stop offset="100%" stopColor="#818cf8" stopOpacity={0} />
          </linearGradient>
          <linearGradient id="gChk" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#34d399" stopOpacity={0.35} />
            <stop offset="100%" stopColor="#34d399" stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} stroke="rgba(255,255,255,0.05)" />
        <XAxis dataKey="day" {...axis} minTickGap={24} />
        <YAxis allowDecimals={false} {...axis} />
        <Tooltip {...tooltipStyle} />
        <Area animationDuration={500} type="monotone" dataKey="discovered" name="Discovered" stroke="#818cf8" strokeWidth={2} fill="url(#gDisc)" />
        <Area animationDuration={500} type="monotone" dataKey="checked" name="Websites checked" stroke="#34d399" strokeWidth={2} fill="url(#gChk)" />
      </AreaChart>
    </ResponsiveContainer>
  );
}

export function HorizontalBars({ data, color = '#818cf8' }: { data: Array<{ label: string; count: number }>; color?: string }) {
  return (
    <ResponsiveContainer width="100%" height={Math.max(140, data.length * 30)}>
      <BarChart data={data} layout="vertical" margin={{ top: 0, right: 16, left: 8, bottom: 0 }}>
        <XAxis type="number" hide allowDecimals={false} />
        <YAxis type="category" dataKey="label" width={150} {...axis} tick={{ fill: '#b9c2d6', fontSize: 12 }} />
        <Tooltip {...tooltipStyle} formatter={(v: number) => [v, 'Leads']} />
        <Bar animationDuration={500} dataKey="count" fill={color} radius={[0, 6, 6, 0]} maxBarSize={18} />
      </BarChart>
    </ResponsiveContainer>
  );
}
