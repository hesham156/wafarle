import { useEffect } from 'react';

/**
 * فقاعة محادثة حياك (7ayak) على صفحات المتجر العامة.
 *
 * السكربت والمفاتيح من دليل حياك نفسه (hesham156/sallaboot →
 * docs/custom_store_integration.md، قسم «الويدجت على الموقع»):
 *
 *   window.SallaChatConfig = { storeId, apiUrl, primaryColor, storeName }
 *   <script src="https://7ayak.app/widget.js" async>
 *
 * apiUrl لازم يتحدد صراحةً: القيمة الافتراضية داخل widget.js بتشاور على بيئة
 * تطوير حياك (sallaboot-t.up.railway.app)، مش على 7ayak.app.
 *
 * الويدجت بيقرأ الاسم واللون من لوحة حياك كمان (/chat/widget-config)، فأي تعديل
 * من اللوحة يظهر على الموقع من غير تغيير كود.
 *
 * storeId معرّف عام (بيظهر في سنيبت أي متجر يركّب الويدجت)، مش سر — السر هو
 * signing_secret وده على السيرفر بس.
 */
const HAYYAK_STORE_ID = 'pexelco';
const HAYYAK_API_URL = 'https://7ayak.app';
const SCRIPT_ID = 'hayyak-widget-script';
const WIDGET_ID = 'salla-chat-widget';

/**
 * تحميل السكربت بعد أول تفاعل من الزائر (أو بعد اكتمال التحميل + مهلة قصيرة).
 *
 * widget.js بيحمّل ملفات حياك ويفتح اتصال شبكة من طرف تالت، وتحميله مع أول رسم
 * بينافس صور الهيرو والخطوط على شبكة الجوال. الفقاعة مش جزء من LCP ولا من المحتوى
 * اللي الزائر بيقراه أول ثانية، فتأجيلها آمن: أول لمسة/تمريرة بتظهرها.
 */
function onFirstInteraction(cb: () => void): void {
  const events: (keyof WindowEventMap)[] = ['pointerdown', 'keydown', 'scroll', 'touchstart', 'wheel'];
  let done = false;
  let timer = 0;
  const fire = () => {
    if (done) return;
    done = true;
    events.forEach((e) => window.removeEventListener(e, fire, { capture: true } as EventListenerOptions));
    window.clearTimeout(timer);
    cb();
  };
  events.forEach((e) => window.addEventListener(e, fire, { capture: true, passive: true }));
  timer = window.setTimeout(() => {
    const afterLoad = () => window.setTimeout(fire, 3000);
    if (document.readyState === 'complete') afterLoad();
    else window.addEventListener('load', afterLoad, { once: true });
  }, 1500);
}

const HayyakWidget: React.FC = () => {
  useEffect(() => {
    // إعدادات حياك قبل تحميل السكربت — widget.js بيقرأها لحظة التنفيذ
    (window as unknown as Record<string, unknown>).SallaChatConfig = {
      storeId: HAYYAK_STORE_ID,
      apiUrl: HAYYAK_API_URL,
      primaryColor: '#12c2a0',
      storeName: 'وفرلي',
    };

    // السكربت بيتنفّذ مرة واحدة وبيبني الفقاعة في body. لو رجعنا لصفحة عامة بعد
    // ما الفقاعة اتشالت، بنشيل الوسم ونضيفه تاني عشان السكربت يشتغل من جديد.
    document.getElementById(SCRIPT_ID)?.remove();
    document.getElementById(WIDGET_ID)?.remove();

    let cancelled = false;
    onFirstInteraction(() => {
      if (cancelled) return;
      const script = document.createElement('script');
      script.id = SCRIPT_ID;
      script.src = `${HAYYAK_API_URL}/widget.js`;
      script.async = true;
      document.body.appendChild(script);
    });

    return () => {
      cancelled = true;
      document.getElementById(WIDGET_ID)?.remove();
      document.getElementById(SCRIPT_ID)?.remove();
    };
  }, []);

  return null;
};

export default HayyakWidget;
