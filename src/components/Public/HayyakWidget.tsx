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

    const script = document.createElement('script');
    script.id = SCRIPT_ID;
    script.src = `${HAYYAK_API_URL}/widget.js`;
    script.async = true;
    document.body.appendChild(script);

    return () => {
      document.getElementById(WIDGET_ID)?.remove();
      document.getElementById(SCRIPT_ID)?.remove();
    };
  }, []);

  return null;
};

export default HayyakWidget;
