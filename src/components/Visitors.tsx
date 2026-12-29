import React, { useCallback, useEffect, useState } from 'react';
import { Eye, Loader2, RefreshCw, Users } from 'lucide-react';
import { apiRequest } from '../lib/supabase';
import { shortVisitorId, visitorTier, pagesPerVisit, VISITOR_TIER_LABEL } from '../../shared/visitorStats.js';

/**
 * شاشة الزيارات: كام زيارة النهارده، أكتر الصفحات زيارة، وأكتر الزوار رجوعاً.
 *
 * الأرقام كلها من analytics_events — قياس أول-طرف بيتبعت من متصفح الزائر نفسه
 * (src/lib/funnel.ts)، مفيش فيه IP ولا اسم ولا بريد ولا تليفون: معرّف عشوائي في
 * متصفح الزائر بيفرّق متصفح عن متصفح وبس. أدوات الفحص (headless) مستثناة عند
 * الإرسال، فالأرقام زوار حقيقيين.
 */

type Today = { views: number; visitors: number };
type Day = { day: string; views: number; visitors: number };
type Page = { path: string; views: number; visitors: number };
type Visitor = { session_id: string; days: number; views: number; first_seen: string; last_seen: string; device: string | null };
type Payload = { days: number; today: Today; by_day: Day[]; top_pages: Page[]; top_visitors: Visitor[] };

const nf = (n: number) => Number(n || 0).toLocaleString('ar-EG-u-ca-gregory-nu-latn');
const dayLabel = (iso: string) => {
  const d = new Date(`${iso}T00:00:00`);
  return d.toLocaleDateString('ar-EG-u-ca-gregory-nu-latn', { weekday: 'short', day: 'numeric', month: 'short' });
};
const timeLabel = (iso: string) => {
  const d = new Date(iso);
  return d.toLocaleString('ar-EG-u-ca-gregory-nu-latn', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
};

const Visitors: React.FC = () => {
  const [days, setDays] = useState(30);
  const [data, setData] = useState<Payload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<Payload>(`/admin/analytics/visitors?days=${days}`);
      setData(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذّر تحميل الزيارات');
    } finally {
      setLoading(false);
    }
  }, [days]);

  useEffect(() => { load(); }, [load]);

  const card = 'bg-white rounded-xl border border-gray-200 p-4';
  const today = data?.today || { views: 0, visitors: 0 };
  const maxDay = Math.max(1, ...(data?.by_day || []).map((d) => d.views));

  return (
    <div className="space-y-4" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-bold text-gray-800 flex items-center gap-2">
          <Eye className="w-5 h-5 text-blue-600" />
          زيارات الموقع
        </h2>
        <div className="flex items-center gap-2">
          <select
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
            className="px-3 py-2 border border-gray-300 rounded-lg text-sm"
            aria-label="المدة"
          >
            <option value={7}>آخر ٧ أيام</option>
            <option value={30}>آخر ٣٠ يوم</option>
            <option value={90}>آخر ٩٠ يوم</option>
          </select>
          <button onClick={load} className="px-3 py-2 rounded-lg border border-gray-300 text-sm flex items-center gap-1.5 hover:bg-gray-50">
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            تحديث
          </button>
        </div>
      </div>

      {error && <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl p-3 text-sm">{error}</div>}

      {loading && !data ? (
        <div className="flex items-center justify-center py-16 text-gray-500">
          <Loader2 className="w-6 h-6 animate-spin ml-2" />
          جاري التحميل…
        </div>
      ) : (
        <>
          {/* النهارده */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className={card}>
              <div className="text-xs text-gray-500 mb-1">زيارات النهارده</div>
              <div className="text-2xl font-bold text-gray-900">{nf(today.views)}</div>
            </div>
            <div className={card}>
              <div className="text-xs text-gray-500 mb-1">زوار النهارده</div>
              <div className="text-2xl font-bold text-gray-900">{nf(today.visitors)}</div>
            </div>
            <div className={card}>
              <div className="text-xs text-gray-500 mb-1">صفحات لكل زيارة (النهارده)</div>
              <div className="text-2xl font-bold text-gray-900">{pagesPerVisit(today.views, today.visitors)}</div>
            </div>
            <div className={card}>
              <div className="text-xs text-gray-500 mb-1">إجمالي المدة المختارة</div>
              <div className="text-2xl font-bold text-gray-900">
                {nf((data?.by_day || []).reduce((a, d) => a + d.views, 0))}
              </div>
            </div>
          </div>

          {/* آخر أيام */}
          <div className={card}>
            <h3 className="font-semibold text-gray-800 mb-3">الزيارات يوم بيوم</h3>
            <div className="space-y-1.5 max-h-64 overflow-auto">
              {(data?.by_day || []).slice(0, 14).map((d) => (
                <div key={d.day} className="flex items-center gap-3 text-sm">
                  <span className="w-28 shrink-0 text-gray-500">{dayLabel(d.day)}</span>
                  <div className="flex-1 h-3 bg-gray-100 rounded overflow-hidden">
                    <div className="h-full bg-blue-500" style={{ width: `${Math.round((d.views / maxDay) * 100)}%` }} />
                  </div>
                  <span className="w-24 shrink-0 text-left tabular-nums text-gray-700">
                    {nf(d.views)} زيارة · {nf(d.visitors)} زائر
                  </span>
                </div>
              ))}
              {!(data?.by_day || []).length && <p className="text-sm text-gray-500">مفيش زيارات مسجّلة في المدة دي.</p>}
            </div>
          </div>

          <div className="grid lg:grid-cols-2 gap-4">
            {/* أكتر الصفحات */}
            <div className={card}>
              <h3 className="font-semibold text-gray-800 mb-3">أكتر الصفحات زيارة</h3>
              <div className="space-y-2">
                {(data?.top_pages || []).map((p, i) => (
                  <div key={`${p.path}-${i}`} className="flex items-center justify-between gap-3 text-sm">
                    <span className="truncate text-gray-700" dir="ltr" title={p.path}>{p.path || '/'}</span>
                    <span className="shrink-0 tabular-nums text-gray-600">{nf(p.views)} زيارة · {nf(p.visitors)} زائر</span>
                  </div>
                ))}
                {!(data?.top_pages || []).length && <p className="text-sm text-gray-500">مفيش بيانات بعد.</p>}
              </div>
            </div>

            {/* أكتر الزوار */}
            <div className={card}>
              <h3 className="font-semibold text-gray-800 mb-1 flex items-center gap-2">
                <Users className="w-4 h-4 text-gray-500" />
                أكتر الزوار رجوعاً
              </h3>
              <p className="text-xs text-gray-500 mb-3">معرّف مجهول لكل متصفح — مفيش أي بيانات شخصية.</p>
              <div className="space-y-2">
                {(data?.top_visitors || []).map((v) => {
                  const tier = visitorTier(v.days);
                  return (
                    <div key={v.session_id} className="flex items-center justify-between gap-3 text-sm">
                      <span className="truncate text-gray-700">{shortVisitorId(v.session_id)}</span>
                      <span className="shrink-0 text-gray-600 tabular-nums">
                        {nf(v.days)} يوم · {nf(v.views)} زيارة · آخرها {timeLabel(v.last_seen)}
                      </span>
                      <span className={`shrink-0 text-xs px-2 py-0.5 rounded-full ${
                        tier === 'regular' ? 'bg-green-100 text-green-700' : tier === 'returning' ? 'bg-amber-100 text-amber-700' : 'bg-gray-100 text-gray-600'
                      }`}>
                        {VISITOR_TIER_LABEL[tier]}
                      </span>
                    </div>
                  );
                })}
                {!(data?.top_visitors || []).length && <p className="text-sm text-gray-500">مفيش زوار مسجّلين بعد.</p>}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export default Visitors;
