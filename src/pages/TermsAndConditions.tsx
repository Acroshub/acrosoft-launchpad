import { LegalLayout, LegalSection, LegalList } from "@/components/shared/LegalLayout";
import { LEGAL, SMS_APPOINTMENT_TYPES } from "@/lib/legal";

const link = "text-primary underline underline-offset-2";
const mail = (
  <a href={`mailto:${LEGAL.supportEmail}`} className={link}>{LEGAL.supportEmail}</a>
);

const TermsAndConditions = () => (
  <LegalLayout title="Terms and Conditions">
    <LegalSection title="1. About these terms">
      <p>
        These terms apply when you use the website of {LEGAL.legalName} ("{LEGAL.brand}", "we", "us"), schedule
        an appointment with us through any of our booking pages, and receive messages from us about your
        appointments. By doing so you agree to them.
        Our <a href={LEGAL.privacyPath} className={link}>Privacy Policy</a> explains how we handle your information.
      </p>
    </LegalSection>

    <LegalSection title="2. Our services">
      <p>
        {LEGAL.brand} helps small businesses grow with consulting, digital marketing and software development
        services, and coordinates service appointments for the people who contact us, assigning each one to a
        qualified service professional. The specific scope, price and timeline of any service is agreed with you
        separately.
      </p>
    </LegalSection>

    <LegalSection id="appointments" title="3. Your appointments and who attends them">
      <p>
        Every appointment you schedule through any {LEGAL.brand} booking page (on our website or through our
        scheduling links) is an appointment with {LEGAL.legalName}. When you submit a booking page, you become a
        contact of {LEGAL.legalName}: we receive, manage and confirm your appointment.
      </p>
      <p>
        {LEGAL.brand} designates who attends each appointment: a member of our team or an independent service
        professional we assign for the type of service you requested (for example, a tree service company for an
        on-site estimate). Each assigned professional has its own calendar in our scheduling system, which is how
        we show you the times available for your appointment. We share with the assigned professional only the
        appointment details it needs to prepare for and attend your appointment.
      </p>
      <p>
        {LEGAL.legalName} remains the sender of every appointment message you agree to receive, whoever attends
        your appointment.
      </p>
    </LegalSection>

    <LegalSection id="sms" title="4. SMS messaging program: Appointment Reminders">
      <LegalList items={[
        <><strong>Program name:</strong> {LEGAL.brand} Appointment Reminders, sent by {LEGAL.legalName}.</>,
        <><strong>What you will receive:</strong> text messages about the appointments you schedule with {LEGAL.brand} ({SMS_APPOINTMENT_TYPES}), including appointments attended by a service professional we assign: a confirmation, reminders before the appointment, and a notice if it is rescheduled or canceled. Every message identifies {LEGAL.brand} as the sender. We do not send marketing or promotional messages through this program.</>,
        <><strong>How you opt in:</strong> by checking the separate, unchecked text-message consent box on our{" "}
          <a href={LEGAL.smsSignupPath} className={link}>SMS sign-up page</a> or on our appointment booking form, and submitting the form. Opting in is optional and is not a condition of scheduling an appointment or of buying anything.</>,
        <><strong>Message frequency:</strong> varies depending on your appointments.</>,
        <><strong>Costs:</strong> message and data rates may apply, depending on your mobile plan. We do not charge you for the messages.</>,
        <><strong>Opt out:</strong> reply <strong>STOP</strong> to any message at any time. You will get one confirmation message and then no more texts. Opting out of text messages does not cancel your appointment.</>,
        <><strong>Help:</strong> reply <strong>HELP</strong> to any message, or email {mail}.</>,
        <><strong>Carriers:</strong> wireless carriers and their partners are not liable for delayed or undelivered messages.</>,
        <><strong>Your information:</strong> see our <a href={`${LEGAL.privacyPath}#sms`} className={link}>Privacy Policy</a>. We do not share your mobile information or your opt-in consent with third parties for marketing or promotional purposes.</>,
      ]} />
    </LegalSection>

    <LegalSection title="5. Your responsibilities">
      <LegalList items={[
        "Give accurate information, including a mobile number that belongs to you",
        "Only schedule real appointments you intend to keep, and let us know if you need to reschedule",
        "Not misuse our website or systems, interfere with them or attempt to access them without authorization",
      ]} />
    </LegalSection>

    <LegalSection title="6. Availability and changes">
      <p>
        We try to keep our website available and our messages timely, but we do not guarantee uninterrupted
        service or that every message will be delivered. We may update these terms; the "Last updated" date shows
        the latest version.
      </p>
    </LegalSection>

    <LegalSection title="7. Disclaimer and limit of liability">
      <p>
        Our website and messages are provided "as is". To the fullest extent permitted by law, {LEGAL.legalName} is
        not liable for indirect or consequential damages arising from their use.
      </p>
    </LegalSection>

    <LegalSection title="8. Contact us">
      <p>
        {LEGAL.legalName}<br />
        {LEGAL.address}<br />
        Email: {mail}<br />
        Phone: <a href={LEGAL.phoneHref} className={link}>{LEGAL.phone}</a>
      </p>
    </LegalSection>
  </LegalLayout>
);

export default TermsAndConditions;
