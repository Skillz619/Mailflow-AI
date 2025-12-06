import { CONFIG } from '../config';

const BASE_URL = CONFIG.EMAIL_INTELLIGENCE_API_BASE?.trim();

// Debug logging
if (BASE_URL) {
  console.log('✅ AI Intelligence Service configured:', BASE_URL);
} else {
  console.warn('⚠️ AI Intelligence Service not configured (EMAIL_INTELLIGENCE_API_BASE is empty)');
}

function buildEmailPayload(email) {
  return {
    from_email: email.email || email.from || '',
    to: [], // We don't currently track full "to" list on the client
    subject: email.subject || '',
    body: email.body || email.snippet || '',
  };
}

const priorityRank = (value) => {
  if (!value) return 0;
  const v = String(value).toLowerCase();
  if (v === 'high') return 3;
  if (v === 'medium') return 2;
  if (v === 'low') return 1;
  return 0;
};

export async function classifyEmailWithIntelligence(email, userId = 'default-user') {
  if (!BASE_URL) return null;

  try {
    // Add timeout to prevent hanging (5 seconds max)
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5000);

    const resp = await fetch(`${BASE_URL}/email/intelligence`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        user_id: userId || 'default-user',
        email: buildEmailPayload(email),
      }),
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    if (!resp.ok) {
      console.error('Email intelligence HTTP error', resp.status);
      return null;
    }

    const data = await resp.json();
    return data;
  } catch (err) {
    // Silently fail - don't spam console if service is down
    if (err.name !== 'AbortError') {
      console.warn('Email intelligence request failed (service may be unavailable)');
    }
    return null;
  }
}

export async function enrichEmailsWithIntelligence(emails, userId = 'default-user') {
  if (!BASE_URL) {
    console.warn('⚠️ Skipping AI enrichment - BASE_URL not set');
    return emails;
  }

  console.log(`🤖 Enriching ${emails.length} emails with AI intelligence...`);
  const max = CONFIG.INTELLIGENCE_MAX_EMAILS || 200;
  const batchSize = CONFIG.INTELLIGENCE_BATCH_SIZE || 10;

  const target = emails.slice(0, Math.min(max, emails.length));

  // Process batches with error handling - don't block if service is slow/down
  for (let i = 0; i < target.length; i += batchSize) {
    const batch = target.slice(i, i + batchSize);

    try {
      // Use Promise.allSettled so one failure doesn't stop the rest
      const results = await Promise.allSettled(
        batch.map((email) => classifyEmailWithIntelligence(email, userId)),
      );

      let prioritiesSet = 0;
      results.forEach((result, idx) => {
        if (result.status === 'fulfilled' && result.value) {
          const intel = result.value;
          const email = batch[idx];

          const incomingPriority = intel.priority?.label;
          if (incomingPriority) {
            const currentRank = priorityRank(email.priority);
            const newRank = priorityRank(incomingPriority);
            if (newRank > currentRank) {
              email.priority = incomingPriority;
              email.priorityConfidence = intel.priority.confidence;
              prioritiesSet++;
            }
          }

          const baseCats =
            intel.category?.base_categories?.map((c) => c.category) || [];
          const customCats = intel.category?.custom_categories || [];
          const allCats =
            intel.category?.all_categories || [...baseCats, ...customCats];

          if (Array.isArray(allCats) && allCats.length > 0) {
            const existing = Array.isArray(email.categories)
              ? email.categories
              : [];
            const merged = Array.from(new Set([...existing, ...allCats]));
            email.categories = merged;
          }
        }
      });
    } catch (err) {
      // Continue processing even if batch fails
      console.warn('Batch intelligence processing failed, continuing...', err);
    }
  }

  const prioritiesCount = emails.filter(e => e.priority).length;
  console.log(`✅ AI enrichment complete. ${prioritiesCount} emails now have priority labels.`);
  return emails;
}

export async function sendEmailFeedback(email, priorityPredicted, priorityCorrect, categoryLabels = [], userId = 'default-user') {
  if (!BASE_URL) {
    console.warn('Email Intelligence API base URL not configured. Feedback will not be sent.');
    return false;
  }

  try {
    const resp = await fetch(`${BASE_URL}/email/feedback`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        user_id: userId || 'default-user',
        email: buildEmailPayload(email),
        priority_predicted: priorityPredicted,
        priority_correct: priorityCorrect,
        category_labels: categoryLabels,
      }),
    });

    if (!resp.ok) {
      const errorText = await resp.text().catch(() => 'Unknown error');
      console.error('Email feedback HTTP error', resp.status, errorText);
      return false;
    }

    await resp.json().catch(() => null);
    return true;
  } catch (err) {
    console.error('Email feedback request failed', err);
    console.error('BASE_URL was:', BASE_URL);
    return false;
  }
}

export async function retrainEmailIntelligence(mode = 'incremental') {
  if (!BASE_URL) {
    console.warn('⚠️ EMAIL_INTELLIGENCE_API_BASE is not set. Cannot retrain model.');
    return false;
  }

  try {
    const url = `${BASE_URL}/email/retrain${mode ? `?mode=${mode}` : ''}`;
    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
    });

    if (!resp.ok) {
      const errorText = await resp.text().catch(() => 'Unknown error');
      console.error(`Email retrain HTTP error ${resp.status}:`, errorText);
      return false;
    }

    const result = await resp.json().catch(() => null);
    if (result?.ok) {
      console.log('✅ Model retraining started:', result.message);
      return true;
    } else {
      console.error('Email retrain failed:', result?.message || 'Unknown error');
      return false;
    }
  } catch (err) {
    console.error('Email retrain request failed:', err);
    return false;
  }
}



