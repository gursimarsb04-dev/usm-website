// Loads gtag.js for GA4 (always) and Google Ads (when its ID is configured).
// Both are public IDs, safe to ship in client code.
//
// Static `process.env.NEXT_PUBLIC_*` reads so Next.js inlines values at build.
import Script from 'next/script';

const GA_MEASUREMENT_ID = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID ?? 'G-YNXL23V85V';
const GOOGLE_ADS_ID = process.env.NEXT_PUBLIC_GOOGLE_ADS_ID;

export default function Analytics() {
  // USM's GA4 property; env var overrides (e.g. to point previews elsewhere).
  const ids = [GA_MEASUREMENT_ID, GOOGLE_ADS_ID].filter(Boolean) as string[];
  if (!ids.length) return null;
  return (
    <>
      <Script src={`https://www.googletagmanager.com/gtag/js?id=${ids[0]}`} strategy="afterInteractive" />
      <Script id="gtag-init" strategy="afterInteractive">
        {`var dbg={};try{if(/[?&]ga_debug=1/.test(location.search))sessionStorage.setItem('ga_debug','1');if(sessionStorage.getItem('ga_debug')==='1')dbg={debug_mode:true};}catch(e){}window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}window.gtag=gtag;gtag('js',new Date());${ids
          .map((id) => `gtag('config',${JSON.stringify(id)},dbg);`)
          .join('')}`}
      </Script>
    </>
  );
}
