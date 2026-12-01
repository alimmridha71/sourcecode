import { Body, Button, Container, Head, Heading, Hr, Html, Preview, Section, Text } from "@react-email/components";
import type { ReactNode } from "react";

const brand = { primary: "#7915DF", text: "#25212C", muted: "#767676", bg: "#FCFBFE" };

function Layout({ preview, title, children, brandName }: { preview: string; title: string; children: ReactNode; brandName: string }) {
  return (
    <Html>
      <Head />
      <Preview>{preview}</Preview>
      <Body style={{ backgroundColor: brand.bg, fontFamily: "Inter, Arial, sans-serif", color: brand.text, margin: 0 }}>
        <Container style={{ maxWidth: 560, margin: "32px auto", backgroundColor: "#fff", borderRadius: 12, padding: 32, border: "1px solid #ece8f3" }}>
          <Text style={{ fontSize: 20, fontWeight: 800, color: brand.primary, margin: 0 }}>{brandName}</Text>
          <Heading as="h1" style={{ fontSize: 22, margin: "24px 0 12px" }}>
            {title}
          </Heading>
          {children}
          <Hr style={{ borderColor: "#ece8f3", margin: "28px 0 16px" }} />
          <Text style={{ fontSize: 12, color: brand.muted }}>
            You received this email because of activity on your {brandName} account. If this wasn&apos;t you, please contact support.
          </Text>
        </Container>
      </Body>
    </Html>
  );
}

function Cta({ href, label }: { href: string; label: string }) {
  return (
    <Section style={{ margin: "24px 0" }}>
      <Button href={href} style={{ backgroundColor: brand.primary, color: "#fff", padding: "12px 20px", borderRadius: 8, fontWeight: 600 }}>
        {label}
      </Button>
    </Section>
  );
}

const p = { fontSize: 15, lineHeight: "24px" };

export type EmailTemplate =
  | { template: "welcome"; data: { name: string; url: string } }
  | { template: "order_confirmation"; data: { name: string; orderNumber: string; total: string; items: string[]; url: string } }
  | { template: "payment_confirmation"; data: { name: string; orderNumber: string; total: string; method: string; url: string } }
  | { template: "payment_failed"; data: { name: string; orderNumber: string; url: string } }
  | { template: "download_available"; data: { name: string; products: string[]; url: string } }
  | { template: "membership_activated"; data: { name: string; plan: string; expires: string; url: string } }
  | { template: "membership_expiring"; data: { name: string; plan: string; expires: string; url: string } }
  | { template: "membership_renewed"; data: { name: string; plan: string; expires: string; url: string } }
  | { template: "refund_confirmation"; data: { name: string; orderNumber: string; amount: string } }
  | { template: "ticket_update"; data: { name: string; ticketNumber: string; subject: string; message: string; url: string } }
  | { template: "admin_order"; data: { orderNumber: string; total: string; customer: string; url: string } }
  | { template: "admin_verify_payment"; data: { orderNumber: string; total: string; customer: string; wallet: string; trxId: string; sender: string; url: string } }
  | { template: "payment_rejected"; data: { name: string; orderNumber: string; reason: string; url: string } }
  | { template: "admin_payment_review"; data: { orderNumber: string; reason: string; provider: string; url: string } }
  | { template: "ticket_created"; data: { name: string; ticketNumber: string; subject: string; url: string } }
  | { template: "admin_new_ticket"; data: { ticketNumber: string; subject: string; priority: string; customer: string; url: string } }
  | { template: "admin_payment_review_digest"; data: { open: number; url: string } }
  | { template: "admin_maintenance_failure"; data: { job: string; runKey: string; error: string; url: string } };

export function renderTemplate(t: EmailTemplate, brandName: string): { subject: string; element: ReactNode } {
  switch (t.template) {
    case "welcome":
      return {
        subject: `Welcome to ${brandName}`,
        element: (
          <Layout brandName={brandName} preview="Your account is ready" title={`Welcome, ${t.data.name}!`}>
            <Text style={p}>Your account is ready. Browse premium source code, SaaS starters and themes — your purchases will appear in your dashboard.</Text>
            <Cta href={t.data.url} label="Go to your account" />
          </Layout>
        ),
      };
    case "order_confirmation":
      return {
        subject: `Order ${t.data.orderNumber} received`,
        element: (
          <Layout brandName={brandName} preview={`Order ${t.data.orderNumber}`} title="We received your order">
            <Text style={p}>Hi {t.data.name}, thanks for your order {t.data.orderNumber}.</Text>
            {t.data.items.map((i) => (
              <Text key={i} style={{ ...p, margin: 0 }}>• {i}</Text>
            ))}
            <Text style={{ ...p, fontWeight: 700 }}>Total: {t.data.total}</Text>
            <Cta href={t.data.url} label="View order" />
          </Layout>
        ),
      };
    case "payment_confirmation":
      return {
        subject: `Payment confirmed — ${t.data.orderNumber}`,
        element: (
          <Layout brandName={brandName} preview="Payment confirmed" title="Payment confirmed">
            <Text style={p}>Hi {t.data.name}, we verified your payment of {t.data.total} via {t.data.method} for order {t.data.orderNumber}.</Text>
            <Cta href={t.data.url} label="View invoice" />
          </Layout>
        ),
      };
    case "payment_failed":
      return {
        subject: `Payment not completed — ${t.data.orderNumber}`,
        element: (
          <Layout brandName={brandName} preview="Payment not completed" title="Your payment didn't go through">
            <Text style={p}>Hi {t.data.name}, the payment for order {t.data.orderNumber} was not completed. No money was captured by us. You can try again from your cart.</Text>
            <Cta href={t.data.url} label="Try again" />
          </Layout>
        ),
      };
    case "download_available":
      return {
        subject: "Your downloads are ready",
        element: (
          <Layout brandName={brandName} preview="Downloads ready" title="Your downloads are ready">
            <Text style={p}>Hi {t.data.name}, the following products are available in your account:</Text>
            {t.data.products.map((i) => (
              <Text key={i} style={{ ...p, margin: 0 }}>• {i}</Text>
            ))}
            <Cta href={t.data.url} label="Open My Downloads" />
          </Layout>
        ),
      };
    case "membership_activated":
    case "membership_renewed":
      return {
        subject: t.template === "membership_activated" ? `${t.data.plan} activated` : `${t.data.plan} renewed`,
        element: (
          <Layout brandName={brandName} preview="Membership update" title={t.template === "membership_activated" ? "Membership activated" : "Membership renewed"}>
            <Text style={p}>Hi {t.data.name}, your {t.data.plan} is active. Access until: {t.data.expires}.</Text>
            <Cta href={t.data.url} label="View membership" />
          </Layout>
        ),
      };
    case "membership_expiring":
      return {
        subject: `Your ${t.data.plan} expires soon`,
        element: (
          <Layout brandName={brandName} preview="Membership expiring" title="Your membership expires soon">
            <Text style={p}>Hi {t.data.name}, your {t.data.plan} expires on {t.data.expires}. Renew to keep your access.</Text>
            <Cta href={t.data.url} label="Renew membership" />
          </Layout>
        ),
      };
    case "refund_confirmation":
      return {
        subject: `Refund processed — ${t.data.orderNumber}`,
        element: (
          <Layout brandName={brandName} preview="Refund processed" title="Refund processed">
            <Text style={p}>Hi {t.data.name}, a refund of {t.data.amount} for order {t.data.orderNumber} has been processed. Depending on your bank it may take a few days to appear.</Text>
          </Layout>
        ),
      };
    case "ticket_update":
      return {
        subject: `[${t.data.ticketNumber}] ${t.data.subject}`,
        element: (
          <Layout brandName={brandName} preview="Support ticket update" title="New reply on your ticket">
            <Text style={p}>Hi {t.data.name}, there is a new reply on ticket {t.data.ticketNumber}:</Text>
            <Text style={{ ...p, backgroundColor: brand.bg, padding: 12, borderRadius: 8 }}>{t.data.message}</Text>
            <Cta href={t.data.url} label="View ticket" />
          </Layout>
        ),
      };
    case "ticket_created":
      return {
        subject: `[${t.data.ticketNumber}] We received your request`,
        element: (
          <Layout brandName={brandName} preview="Support ticket received" title="We received your support request">
            <Text style={p}>Hi {t.data.name}, thanks for contacting us. Your ticket {t.data.ticketNumber} ({t.data.subject}) is open and our team will reply soon.</Text>
            <Cta href={t.data.url} label="View ticket" />
          </Layout>
        ),
      };
    case "admin_new_ticket":
      return {
        subject: `New support ticket ${t.data.ticketNumber} (${t.data.priority}): ${t.data.subject}`,
        element: (
          <Layout brandName={brandName} preview="New support ticket" title="New support ticket">
            <Text style={p}>{t.data.customer} opened ticket {t.data.ticketNumber} with priority {t.data.priority}: {t.data.subject}</Text>
            <Cta href={t.data.url} label="Open ticket" />
          </Layout>
        ),
      };
    case "admin_payment_review_digest":
      return {
        subject: `${t.data.open} payment(s) waiting for review`,
        element: (
          <Layout brandName={brandName} preview="Payments waiting for review" title="Payments waiting for review">
            <Text style={p}>{t.data.open} payment(s) are in the review queue. No access was granted for them. Check each one in the provider dashboard, then resolve it.</Text>
            <Cta href={t.data.url} label="Open review queue" />
          </Layout>
        ),
      };
    case "admin_maintenance_failure":
      return {
        subject: `Scheduled job failed: ${t.data.job} (${t.data.runKey})`,
        element: (
          <Layout brandName={brandName} preview="A scheduled job failed" title="A scheduled maintenance job failed">
            <Text style={p}>The job {t.data.job} failed 3 times for {t.data.runKey}. It will run again in the next period.</Text>
            <Text style={{ ...p, backgroundColor: brand.bg, padding: 12, borderRadius: 8 }}>{t.data.error}</Text>
            <Cta href={t.data.url} label="Open admin" />
          </Layout>
        ),
      };
    case "admin_verify_payment":
      return {
        subject: `Verify ${t.data.wallet} payment — ${t.data.orderNumber} (${t.data.total})`,
        element: (
          <Layout brandName={brandName} preview="Payment waiting for verification" title="Payment waiting for verification">
            <Text style={p}>
              {t.data.customer} says they sent {t.data.total} by {t.data.wallet} from {t.data.sender}. TrxID: <b>{t.data.trxId}</b>.
            </Text>
            <Text style={p}>Check your {t.data.wallet} app for this TrxID and amount, then confirm or reject the order.</Text>
            <Cta href={t.data.url} label="Open order" />
          </Layout>
        ),
      };
    case "admin_payment_review":
      return {
        subject: `Payment needs review — ${t.data.orderNumber} (${t.data.reason})`,
        element: (
          <Layout brandName={brandName} preview="A payment needs your review" title="A payment needs your review">
            <Text style={p}>
              A {t.data.provider} payment for order {t.data.orderNumber} was not applied automatically: <b>{t.data.reason}</b>. No access was granted.
            </Text>
            <Text style={p}>Check it in your payment provider dashboard, then refund it or resolve it in the review queue.</Text>
            <Cta href={t.data.url} label="Open review queue" />
          </Layout>
        ),
      };
    case "payment_rejected":
      return {
        subject: `Payment could not be verified — ${t.data.orderNumber}`,
        element: (
          <Layout brandName={brandName} preview="Payment not verified" title="We could not verify your payment">
            <Text style={p}>Hi {t.data.name}, we could not find the payment for order {t.data.orderNumber}. Reason: {t.data.reason}</Text>
            <Text style={p}>If you did pay, reply to this email or open a support ticket with your payment SMS.</Text>
            <Cta href={t.data.url} label="Contact support" />
          </Layout>
        ),
      };
    case "admin_order":
      return {
        subject: `New paid order ${t.data.orderNumber} (${t.data.total})`,
        element: (
          <Layout brandName={brandName} preview="New order" title="New paid order">
            <Text style={p}>Order {t.data.orderNumber} from {t.data.customer} was paid: {t.data.total}.</Text>
            <Cta href={t.data.url} label="Open in admin" />
          </Layout>
        ),
      };
  }
}
