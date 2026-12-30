import { headers } from "next/headers";
import Script from "next/script";
import { getSettings } from "@/lib/data/settings";

export async function TrackingScripts() {
  const settings = await getSettings();
  if (!settings.tracking?.enabled) return null;

  const pixelId = /^\d{5,25}$/.test(settings.tracking.facebook_pixel_id ?? "") ? settings.tracking.facebook_pixel_id : "";
  const gtmId = /^GTM-[A-Z0-9]{4,12}$/.test(settings.tracking.gtm_id ?? "") ? settings.tracking.gtm_id : "";
  const gaId = /^G-[A-Z0-9]{4,16}$/.test(settings.tracking.ga_measurement_id ?? "") ? settings.tracking.ga_measurement_id : "";

  if (!pixelId && !gtmId && !gaId) return null;

  const nonce = (await headers()).get("x-nonce") ?? undefined;

  return (
    <>
      {gtmId ? (
        <Script id="gtm-init" strategy="afterInteractive" nonce={nonce}>
          {`(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','${gtmId}');`}
        </Script>
      ) : null}

      {gaId ? (
        <>
          <Script src={`https://www.googletagmanager.com/gtag/js?id=${gaId}`} strategy="afterInteractive" nonce={nonce} />
          <Script id="ga4-init" strategy="afterInteractive" nonce={nonce}>
            {`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${gaId}');`}
          </Script>
        </>
      ) : null}

      {pixelId ? (
        <Script id="fb-pixel-init" strategy="afterInteractive" nonce={nonce}>
          {`!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','${pixelId}');fbq('track','PageView');`}
        </Script>
      ) : null}
    </>
  );
}
