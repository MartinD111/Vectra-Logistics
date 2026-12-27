'use client';

import type { ReactNode } from 'react';
import {
  ShieldCheck,
  Package,
  TrendingUp,
  Clock,
  CreditCard,
  Zap,
  Star,
  CheckCircle2,
  MapPin,
  Truck,
  Users,
  MessageSquare,
} from 'lucide-react';
import { VxAvatar, VxBadge, VxCard } from '@vectra/ui';

// ─── Sample Preview Data ───────────────────────────────────────────────────────
const company = {
  id: 1,
  name: 'TransEurope Logistics GmbH',
  country: 'Germany',
  countryFlag: '🇩🇪',
  initials: 'TE',
  isVerified: true,
  memberSince: 2021,
  yearsOnPlatform: 4,
  fleetSize: 48,
  stats: {
    totalShipments: 1284,
    successRate: 97.3,
    onTimeDelivery: 94.1,
    paymentReliability: 98.5,
    avgPaymentSpeed: 2.3,
    avgRating: 4.8,
    totalReviews: 347,
  },
  verification: {
    businessRegistration: true,
    vatNumber: 'DE123456789',
    transportLicense: 'EU-TL-2019-4821',
  },
};

const reviews = [
  {
    id: 1,
    author: 'Marcus H.',
    role: 'Shipper',
    rating: 5,
    text: 'Delivered on time despite difficult weather conditions. Excellent communication throughout.',
    date: '12 May 2025',
  },
  {
    id: 2,
    author: 'Anna K.',
    role: 'Shipper',
    rating: 5,
    text: 'Professional service, cargo arrived in perfect condition. Will use again.',
    date: '3 Apr 2025',
  },
  {
    id: 3,
    author: 'Peter V.',
    role: 'Shipper',
    rating: 4,
    text: 'Good communication but loading took longer than agreed.',
    date: '18 Mar 2025',
  },
];

const ratingBreakdown = {
  asCarrier: [
    { label: 'Delivery Punctuality', score: 4.9 },
    { label: 'Cargo Condition', score: 4.8 },
    { label: 'Communication', score: 4.7 },
  ],
  asShipper: [
    { label: 'Payment Speed', score: 4.9 },
    { label: 'Loading Conditions', score: 4.6 },
    { label: 'Shipment Accuracy', score: 4.8 },
  ],
};

// ─── Star Components ───────────────────────────────────────────────────────────

function StarFull({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="currentColor" className="text-vx-risk-a-dot" aria-hidden="true">
      <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.286 3.957a1 1 0 00.95.69h4.162c.969 0 1.371 1.24.588 1.81l-3.37 2.448a1 1 0 00-.364 1.118l1.286 3.957c.3.921-.755 1.688-1.54 1.118l-3.37-2.448a1 1 0 00-1.175 0l-3.37 2.448c-.784.57-1.838-.197-1.539-1.118l1.286-3.957a1 1 0 00-.364-1.118L2.063 9.384c-.783-.57-.38-1.81.588-1.81h4.162a1 1 0 00.95-.69L9.049 2.927z" />
    </svg>
  );
}

function StarEmpty({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.5} className="text-vx-ink-3" aria-hidden="true">
      <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.286 3.957a1 1 0 00.95.69h4.162c.969 0 1.371 1.24.588 1.81l-3.37 2.448a1 1 0 00-.364 1.118l1.286 3.957c.3.921-.755 1.688-1.54 1.118l-3.37-2.448a1 1 0 00-1.175 0l-3.37 2.448c-.784.57-1.838-.197-1.539-1.118l1.286-3.957a1 1 0 00-.364-1.118L2.063 9.384c-.783-.57-.38-1.81.588-1.81h4.162a1 1 0 00.95-.69L9.049 2.927z" />
    </svg>
  );
}

function StarPartial({ fill = 0.8, size = 20 }: { fill?: number; size?: number }) {
  const id = `partial-${Math.round(fill * 100)}`;
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true">
      <defs>
        <linearGradient id={id}>
          <stop offset={`${fill * 100}%`} stopColor="var(--vx-risk-a-dot)" />
          <stop offset={`${fill * 100}%`} stopColor="transparent" />
        </linearGradient>
      </defs>
      <path
        d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.286 3.957a1 1 0 00.95.69h4.162c.969 0 1.371 1.24.588 1.81l-3.37 2.448a1 1 0 00-.364 1.118l1.286 3.957c.3.921-.755 1.688-1.54 1.118l-3.37-2.448a1 1 0 00-1.175 0l-3.37 2.448c-.784.57-1.838-.197-1.539-1.118l1.286-3.957a1 1 0 00-.364-1.118L2.063 9.384c-.783-.57-.38-1.81.588-1.81h4.162a1 1 0 00.95-.69L9.049 2.927z"
        fill={`url(#${id})`}
        stroke="var(--vx-risk-a-dot)"
        strokeWidth={1}
      />
    </svg>
  );
}

function StarRow({ rating, size = 20 }: { rating: number; size?: number }) {
  return (
    <div className="flex items-center gap-0.5" aria-label={`Rated ${rating.toFixed(1)} out of 5`}>
      {Array.from({ length: 5 }, (_, i) => {
        const full = i + 1;
        if (rating >= full) return <StarFull key={i} size={size} />;
        if (rating >= full - 0.5) return <StarPartial key={i} fill={rating - (full - 1)} size={size} />;
        return <StarEmpty key={i} size={size} />;
      })}
    </div>
  );
}

// ─── Mini rating bar ──────────────────────────────────────────────────────────

function RatingBar({ label, score }: { label: string; score: number }) {
  const pct = (score / 5) * 100;
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between text-vx-label">
        <span className="font-semibold text-vx-ink-2">{label}</span>
        <span className="font-mono font-semibold tabular-nums text-vx-ink">{score.toFixed(1)}</span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-vx-full bg-vx-surface-2">
        <div
          className="h-full rounded-vx-full bg-vx-accent transition-all duration-500"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

// ─── Stat Card ────────────────────────────────────────────────────────────────

function StatCard({
  icon,
  label,
  value,
  accent = false,
}: {
  icon: ReactNode;
  label: string;
  value: ReactNode;
  accent?: boolean;
}) {
  return (
    <VxCard variant="raised" className="flex flex-col gap-3">
      <div
        className={`flex h-10 w-10 items-center justify-center rounded-vx-md ${
          accent ? 'bg-vx-accent-soft text-vx-accent' : 'bg-vx-surface-2 text-vx-ink-2'
        }`}
      >
        {icon}
      </div>
      <div>
        <p className="text-vx-label font-semibold uppercase tracking-wider text-vx-ink-2">{label}</p>
        <p className={`mt-0.5 font-mono text-vx-display font-semibold tabular-nums ${accent ? 'text-vx-accent' : 'text-vx-ink'}`}>
          {value}
        </p>
      </div>
    </VxCard>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function CompanyPage() {
  return (
    <div className="min-h-screen bg-vx-canvas pb-16 text-vx-ink animate-vx-fade-in">
      {/* ── Hero Header ───────────────────────────────────────────────────── */}
      <div className="border-b border-vx-line bg-vx-surface shadow-vx-1">
        <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
          <div className="mb-5 flex flex-wrap items-center gap-3">
            <VxBadge variant="accent">Sample preview</VxBadge>
            <p className="text-vx-label text-vx-ink-2">
              Illustrative company profile layout; metrics below are sample data, not live telemetry.
            </p>
          </div>

          <div className="flex flex-col items-start gap-6 sm:flex-row sm:items-center">
            {/* Avatar */}
            <div className="relative shrink-0">
              <div className="flex h-20 w-20 select-none items-center justify-center rounded-vx-xl bg-vx-accent text-vx-display font-semibold text-vx-accent-fg shadow-vx-1">
                {company.initials}
              </div>
              {company.isVerified && (
                <div className="absolute -bottom-2 -right-2 rounded-vx-full border-2 border-vx-surface bg-vx-risk-g-bg p-1 text-vx-risk-g-fg shadow-vx-1">
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                </div>
              )}
            </div>

            {/* Name & meta */}
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-3">
                <h1 className="text-vx-display font-semibold tracking-tight text-vx-ink">
                  {company.name}
                </h1>
                {company.isVerified && (
                  <VxBadge className="gap-1.5 rounded-vx-full bg-vx-risk-g-bg px-3 py-1 text-vx-risk-g-fg">
                    <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                    Verified Company
                  </VxBadge>
                )}
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-4 text-vx-body text-vx-ink-2">
                <span className="flex items-center gap-1.5">
                  <MapPin className="h-4 w-4" aria-hidden="true" />
                  {company.countryFlag} {company.country}
                </span>
                <span className="flex items-center gap-1.5">
                  <Truck className="h-4 w-4" aria-hidden="true" />
                  <VxBadge variant="neutral" className="border border-vx-line">
                    {company.fleetSize} vehicles
                  </VxBadge>
                </span>
                <span className="flex items-center gap-1.5">
                  <Users className="h-4 w-4" aria-hidden="true" />
                  Active since {company.memberSince} · {company.yearsOnPlatform} years on VECTRA
                </span>
              </div>

              {/* Summary rating pill */}
              <div className="mt-3 flex items-center gap-2">
                <StarRow rating={company.stats.avgRating} size={18} />
                <span className="font-mono text-vx-body font-semibold text-vx-ink">
                  {company.stats.avgRating.toFixed(1)}
                </span>
                <span className="text-vx-body text-vx-ink-2">
                  ({company.stats.totalReviews} reviews)
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ── Content ───────────────────────────────────────────────────────── */}
      <div className="mx-auto max-w-5xl space-y-8 px-4 py-8 sm:px-6 lg:px-8">

        {/* ── Stats Grid ──────────────────────────────────────────────────── */}
        <section className="space-y-5">
          <h2 className="flex items-center gap-2 text-vx-heading font-semibold text-vx-ink">
            <Package className="h-5 w-5 text-vx-accent" aria-hidden="true" />
            Performance Overview
          </h2>

          {/* Row 1 – Operational */}
          <div>
            <p className="mb-3 text-vx-label font-semibold uppercase tracking-wider text-vx-ink-2">
              Operational Metrics
            </p>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <StatCard
                icon={<Package className="h-5 w-5" aria-hidden="true" />}
                label="Total Shipments Completed"
                value={company.stats.totalShipments.toLocaleString()}
              />
              <StatCard
                icon={<TrendingUp className="h-5 w-5" aria-hidden="true" />}
                label="Success Rate"
                value={`${company.stats.successRate}%`}
                accent
              />
              <StatCard
                icon={<Clock className="h-5 w-5" aria-hidden="true" />}
                label="On-Time Delivery"
                value={`${company.stats.onTimeDelivery}%`}
              />
            </div>
          </div>

          {/* Row 2 – Financial */}
          <div>
            <p className="mb-3 text-vx-label font-semibold uppercase tracking-wider text-vx-ink-2">
              Financial Behaviour
            </p>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <StatCard
                icon={<CreditCard className="h-5 w-5" aria-hidden="true" />}
                label="Payment Reliability"
                value={`${company.stats.paymentReliability}%`}
                accent
              />
              <StatCard
                icon={<Zap className="h-5 w-5" aria-hidden="true" />}
                label="Avg Payment Speed"
                value={`${company.stats.avgPaymentSpeed} days`}
              />
            </div>
          </div>

          {/* Row 3 – Reputation */}
          <div>
            <p className="mb-3 text-vx-label font-semibold uppercase tracking-wider text-vx-ink-2">
              Reputation
            </p>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <VxCard variant="raised" className="flex flex-col gap-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-vx-label font-semibold uppercase tracking-wider text-vx-ink-2">
                      Average Rating
                    </p>
                    <p className="mt-1 font-mono text-vx-display font-semibold tabular-nums text-vx-ink">
                      {company.stats.avgRating.toFixed(1)}
                      <span className="text-vx-heading font-normal text-vx-ink-2">/5</span>
                    </p>
                  </div>
                  <div className="flex h-12 w-12 items-center justify-center rounded-vx-lg border border-vx-line bg-vx-risk-a-bg text-vx-risk-a-dot">
                    <Star className="h-6 w-6 fill-current" aria-hidden="true" />
                  </div>
                </div>
                <StarRow rating={company.stats.avgRating} size={24} />
              </VxCard>

              <StatCard
                icon={<MessageSquare className="h-5 w-5" aria-hidden="true" />}
                label="Total Reviews"
                value={`${company.stats.totalReviews.toLocaleString()} reviews`}
              />
            </div>
          </div>
        </section>

        {/* ── Verification ────────────────────────────────────────────────── */}
        <section>
          <h2 className="mb-4 flex items-center gap-2 text-vx-heading font-semibold text-vx-ink">
            <ShieldCheck className="h-5 w-5 text-vx-accent" aria-hidden="true" />
            Verification Status
          </h2>
          <VxCard variant="raised">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <VerificationRow
                label="Business Registration"
                verified={company.verification.businessRegistration}
              />
              <VerificationRow
                label="VAT Number"
                verified={!!company.verification.vatNumber}
                detail={company.verification.vatNumber}
              />
              <VerificationRow
                label="Transport License"
                verified={!!company.verification.transportLicense}
                detail={company.verification.transportLicense}
              />
              <div className="flex items-start gap-3 py-2">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-vx-md border border-vx-line bg-vx-accent-soft text-vx-accent">
                  <Users className="h-4 w-4" aria-hidden="true" />
                </div>
                <div>
                  <p className="text-vx-label font-semibold uppercase tracking-wider text-vx-ink-2">
                    VECTRA Member Since
                  </p>
                  <p className="font-mono text-vx-body font-semibold text-vx-ink">{company.memberSince}</p>
                </div>
              </div>
            </div>
          </VxCard>
        </section>

        {/* ── Rating Breakdown ─────────────────────────────────────────────── */}
        <section>
          <h2 className="mb-4 flex items-center gap-2 text-vx-heading font-semibold text-vx-ink">
            <Star className="h-5 w-5 fill-current text-vx-risk-a-dot" aria-hidden="true" />
            Rating Breakdown
          </h2>
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
            {/* As a Carrier */}
            <VxCard variant="raised">
              <div className="mb-5 flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-vx-md border border-vx-line bg-vx-st-assigned-bg text-vx-st-assigned-fg">
                  <Truck className="h-4 w-4" aria-hidden="true" />
                </div>
                <div>
                  <p className="text-vx-label text-vx-ink-2">As a Carrier</p>
                  <h3 className="text-vx-body font-semibold text-vx-ink">Rated by Shippers</h3>
                </div>
              </div>
              <div className="flex flex-col gap-4">
                {ratingBreakdown.asCarrier.map((item) => (
                  <RatingBar key={item.label} label={item.label} score={item.score} />
                ))}
              </div>
            </VxCard>

            {/* As a Shipper */}
            <VxCard variant="raised">
              <div className="mb-5 flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-vx-md border border-vx-line bg-vx-accent-soft text-vx-accent">
                  <Package className="h-4 w-4" aria-hidden="true" />
                </div>
                <div>
                  <p className="text-vx-label text-vx-ink-2">As a Shipper</p>
                  <h3 className="text-vx-body font-semibold text-vx-ink">Rated by Carriers</h3>
                </div>
              </div>
              <div className="flex flex-col gap-4">
                {ratingBreakdown.asShipper.map((item) => (
                  <RatingBar key={item.label} label={item.label} score={item.score} />
                ))}
              </div>
            </VxCard>
          </div>
        </section>

        {/* ── Reviews ──────────────────────────────────────────────────────── */}
        <section>
          <h2 className="mb-4 flex items-center gap-2 text-vx-heading font-semibold text-vx-ink">
            <MessageSquare className="h-5 w-5 text-vx-accent" aria-hidden="true" />
            Recent Reviews
            <span className="ml-1 text-vx-body font-normal text-vx-ink-2">
              ({company.stats.totalReviews} total)
            </span>
          </h2>
          <div className="flex flex-col gap-4">
            {reviews.map((review) => (
              <ReviewCard key={review.id} review={review} />
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

// ─── Sub-components ────────────────────────────────────────────────────────────

function VerificationRow({
  label,
  verified,
  detail,
}: {
  label: string;
  verified: boolean;
  detail?: string;
}) {
  return (
    <div className="flex items-start gap-3 py-2">
      <div
        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-vx-md border border-vx-line ${
          verified ? 'bg-vx-risk-g-bg text-vx-risk-g-fg' : 'bg-vx-surface-2 text-vx-ink-3'
        }`}
      >
        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
      </div>
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-vx-label font-semibold uppercase tracking-wider text-vx-ink-2">{label}</p>
          <VxBadge
            className={`rounded-vx-full px-2.5 py-0.5 ${
              verified ? 'bg-vx-risk-g-bg text-vx-risk-g-fg' : 'bg-vx-surface-2 text-vx-ink-2'
            }`}
          >
            {verified ? 'Verified' : 'Pending'}
          </VxBadge>
        </div>
        {detail && (
          <p className="mt-1 font-mono text-vx-body font-semibold tracking-wide text-vx-ink">
            {detail}
          </p>
        )}
      </div>
    </div>
  );
}

function ReviewCard({
  review,
}: {
  review: { id: number; author: string; role: string; rating: number; text: string; date: string };
}) {
  return (
    <VxCard variant="raised" padding="md">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <VxAvatar name={review.author} size={32} decorative />
          <div>
            <div className="flex items-center gap-2">
              <p className="text-vx-body font-semibold text-vx-ink">{review.author}</p>
              <VxBadge variant={review.role === 'Shipper' ? 'accent' : 'neutral'}>
                {review.role}
              </VxBadge>
            </div>
            <StarRow rating={review.rating} size={14} />
          </div>
        </div>
        <span className="text-vx-label text-vx-ink-2">{review.date}</span>
      </div>
      <p className="mt-3 text-vx-body leading-relaxed text-vx-ink-2">
        &quot;{review.text}&quot;
      </p>
    </VxCard>
  );
}
