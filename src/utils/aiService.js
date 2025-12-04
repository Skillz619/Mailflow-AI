import { CONFIG } from '../config';

async function callGeminiAPI(prompt, maxTokens = 1024) {
  const apiKey = CONFIG.GEMINI_API_KEY;
  
  if (!apiKey) {
    throw new Error('Gemini API key is missing');
  }
  
  // Use gemini-2.0-flash - confirmed working from your usage stats
  const model = 'gemini-2.0-flash';
  
  console.log('Calling Gemini API with model:', model);
  
  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.7,
            maxOutputTokens: maxTokens
          }
        })
      }
    );
    
    const data = await response.json();
    console.log('Gemini response:', data);
    
    if (data.error) {
      throw new Error(data.error.message || 'Gemini API error');
    }
    
    if (data.candidates?.[0]?.content?.parts?.[0]?.text) {
      return data.candidates[0].content.parts[0].text;
    }
    
    throw new Error('No response from Gemini');
    
  } catch (error) {
    console.error('Gemini API error:', error);
    throw error;
  }
}

export async function generateEmailWithAI(userPrompt) {
  const prompt = `Write a professional email based on this request: "${userPrompt}"

Requirements:
- Write only the email body
- Start with a greeting like "Hi" or "Dear"
- Be professional but friendly
- End with "Best regards" and "[Your Name]"

Write the email now:`;

  return callGeminiAPI(prompt, 1024);
}

export async function generateSubjectWithAI(userPrompt) {
  const prompt = `Write a short email subject line (max 8 words) for: "${userPrompt}". Only output the subject, nothing else.`;

  const subject = await callGeminiAPI(prompt, 30);
  return subject.replace(/^["']|["']$/g, '').replace(/^Subject:\s*/i, '').trim();
}

export async function queryEmailsWithAI(query, emails) {
  const emailContext = emails.slice(0, 20).map(e => ({
    from: e.from,
    subject: e.subject,
    date: new Date(e.date).toLocaleDateString()
  }));
  
  const prompt = `Based on these emails: ${JSON.stringify(emailContext)}
  
Answer: ${query}

Be brief.`;

  return callGeminiAPI(prompt, 500);
}

export function handleLocalQuery(query, emails) {
  const q = query.toLowerCase();
  
  if (q.includes('how many') || q.includes('count')) {
    if (q.includes('unread')) {
      const count = emails.filter(e => e.unread).length;
      return `You have <strong>${count}</strong> unread emails.`;
    }
    return `You have <strong>${emails.length}</strong> total emails.`;
  }
  
  return null;
}