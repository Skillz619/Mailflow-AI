import { useEffect } from 'react';
import { useGmailAPI } from '../hooks/useGmailAPI';
import { useEmail } from '../context/EmailContext';

export default function EmailScheduler() {
  const { sendEmail } = useGmailAPI();
  const { showToast } = useEmail();

  useEffect(() => {
    const checkScheduledEmails = async () => {
      try {
        const scheduledEmails = JSON.parse(localStorage.getItem('scheduledEmails') || '[]');
        const now = new Date();
        const toSend = [];
        const remaining = [];

        for (const email of scheduledEmails) {
          const scheduledTime = new Date(email.scheduledFor);
          
          if (scheduledTime <= now) {
            toSend.push(email);
          } else {
            remaining.push(email);
          }
        }

        // Send emails that are due
        for (const email of toSend) {
          try {
            const success = await sendEmail(email.to, email.cc, email.subject, email.body);
            if (success) {
              showToast(`Scheduled email sent to ${email.to}`, 'success');
            }
          } catch (error) {
            console.error('Error sending scheduled email:', error);
            // Keep the email in the list to retry
            remaining.push(email);
          }
        }

        // Update localStorage with remaining emails
        localStorage.setItem('scheduledEmails', JSON.stringify(remaining));
      } catch (error) {
        console.error('Error checking scheduled emails:', error);
      }
    };

    // Check immediately
    checkScheduledEmails();

    // Check every 30 seconds
    const interval = setInterval(checkScheduledEmails, 30000);

    return () => clearInterval(interval);
  }, [sendEmail, showToast]);

  return null; // This component doesn't render anything
}

