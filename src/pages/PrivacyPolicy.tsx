import { LegalLayout, LegalSection, LegalList } from "@/components/shared/LegalLayout";
import { LEGAL, SMS_APPOINTMENT_TYPES } from "@/lib/legal";

const link = "text-primary underline underline-offset-2";

const PrivacyPolicy = () => (
  <LegalLayout title="Privacy Policy">
    <LegalSection title="1. Who we are">
      <p>
        {LEGAL.legalName} ("{LEGAL.brand}", "we", "us") is a company based in Miami, Florida, that helps small
        businesses grow with consulting, digital marketing and software development services. This policy explains
        how we handle the personal information of our clients and of the people who contact us or schedule an
        appointment ({SMS_APPOINTMENT_TYPES}) through our website or our booking pages, including booking pages
        for service appointments with businesses we work with. Everyone who submits one of these pages becomes a
        contact of {LEGAL.legalName}, and we manage that information as described here.
      </p>
    </LegalSection>

    <LegalSection title="2. Information we collect">
      <p>When you contact us or schedule an appointment with us, we collect what you enter in our forms:</p>
      <LegalList items={[
        "Your name and the name of your business",
        "Your mobile phone number",
        "Your email address",
        "Your business address or location, if the form asks for it",
        "The date and time of your appointment",
      ]} />
      <p>
        If you choose to receive text messages, we also keep a record of your consent: the date and time, the
        exact consent wording you saw and your phone number. We keep technical logs of the messages we send you
        (delivery status and timestamps).
      </p>
    </LegalSection>

    <LegalSection title="3. How we use your information">
      <LegalList items={[
        "To schedule your appointments, provide the services you hired us for and, when your appointment is with a business we work with, coordinate it with that business",
        "To send you confirmations and reminders of your appointments by text message (only if you opted in), email or other channels you agreed to",
        "To respond to your questions and requests, including STOP and HELP replies",
        "To keep our website and systems secure, prevent abuse and meet legal obligations",
      ]} />
    </LegalSection>

    <LegalSection id="sms" title="4. Text messaging (SMS) and your mobile information">
      <p>
        We send appointment-related text messages (confirmations, reminders and changes to appointments you
        scheduled through {LEGAL.brand} booking pages) only to people who opted in by checking the text-message
        consent box on our{" "}
        <a href={LEGAL.smsSignupPath} className={link}>SMS sign-up page</a> or on our appointment booking form.
        Consent is optional and is not required to schedule an appointment or buy anything. You can withdraw it at
        any time by replying <strong>STOP</strong> to any message. We do not send marketing or promotional text messages.
      </p>
      <p>
        <strong>
          No mobile information will be shared with third parties/affiliates for marketing/promotional
          purposes. All the above categories exclude text messaging originator opt-in data and consent; this
          information will not be shared with any third parties.
        </strong>
      </p>
      <p>
        Message frequency varies depending on your appointments. Message and data rates may apply. For more
        details see our <a href={`${LEGAL.termsPath}#sms`} className={link}>SMS terms</a>.
      </p>
    </LegalSection>

    <LegalSection title="5. Who we share information with">
      <p>We do not sell your personal information. We share it only as needed to provide our services:</p>
      <LegalList items={[
        "With service providers that act on our instructions, such as cloud hosting, email delivery and the telecommunications provider that delivers our text messages. They may use your information only to provide those services to us",
        "With the business that will provide the service you booked, when your appointment is with a business we work with, only so it can prepare for and attend that appointment. We never share your text-message opt-in data or consent",
        "When required by law, or to protect the rights, safety and security of our clients and our company",
      ]} />
    </LegalSection>

    <LegalSection title="6. Retention and security">
      <p>
        We keep your information while you are our client and as long as needed to provide our services, meet legal
        obligations and keep proof of your consent. We protect it with industry-standard technical and
        organizational measures, including encrypted connections and access controls. No system is completely
        secure, so we cannot guarantee absolute security.
      </p>
    </LegalSection>

    <LegalSection title="7. Your choices and rights">
      <LegalList items={[
        <>Text messages: reply <strong>STOP</strong> at any time to stop receiving them, or <strong>HELP</strong> for help.</>,
        <>You can ask us to access, correct or delete your information by emailing <a href={`mailto:${LEGAL.supportEmail}`} className={link}>{LEGAL.supportEmail}</a>.</>,
      ]} />
    </LegalSection>

    <LegalSection title="8. Children">
      <p>Our services are not directed to children under 13, and we do not knowingly collect their information.</p>
    </LegalSection>

    <LegalSection title="9. Changes to this policy">
      <p>
        We may update this policy from time to time. The "Last updated" date at the top shows when it last
        changed. If a change affects how we send text messages, we will ask for your consent again where the
        law requires it.
      </p>
    </LegalSection>

    <LegalSection title="10. Contact us">
      <p>
        {LEGAL.legalName}<br />
        {LEGAL.address}<br />
        Email: <a href={`mailto:${LEGAL.supportEmail}`} className={link}>{LEGAL.supportEmail}</a><br />
        Phone: <a href={LEGAL.phoneHref} className={link}>{LEGAL.phone}</a>
      </p>
    </LegalSection>
  </LegalLayout>
);

export default PrivacyPolicy;
