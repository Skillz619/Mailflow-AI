import { CONFIG } from '../config';

const GEMINI_MODELS = ['gemini-2.0-flash', 'gemini-1.5-flash', 'gemini-1.5-pro'];

async function callGeminiAPI(prompt, maxTokens = 1024) {
  const apiKey = CONFIG.GEMINI_API_KEY;
  
  if (!apiKey || apiKey.startsWith('YOUR_')) {
    throw new Error('Gemini API key not configured');
  }
  
  let lastError = null;
  
  for (const model of GEMINI_MODELS) {
    try {
      console.log(`Trying Gemini model: ${model}`);
      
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
      console.log(`Response from ${model}:`, data);
      
      if (data.error) {
        lastError = data.error.message;
        continue;
      }
      
      if (data.candidates?.[0]?.content?.parts?.[0]?.text) {
        return data.candidates[0].content.parts[0].text;
      }
    } catch (e) {
      console.error(`Model ${model} failed:`, e);
      lastError = e.message;
      continue;
    }
  }
  
  throw new Error(lastError || 'All Gemini models failed');
}

export async function generateEmailWithAI(userPrompt) {
  const prompt = `You are an email writing assistant. Write a professional email based on this request:

"${userPrompt}"

Requirements:
- Write only the email body (no subject line)
- Be professional but friendly
- Be concise and clear
- Do not include any greetings like "Subject:" or "To:"
- Start directly with a greeting like "Dear..." or "Hi..." 
- End with an appropriate closing and signature placeholder like "[Your Name]"

Write the email:`;

  return callGeminiAPI(prompt, 1024);
}

export async function generateSubjectWithAI(userPrompt) {
  const prompt = `Based on this email request: "${userPrompt}"
        
Generate a short, professional email subject line (max 10 words). Only output the subject, nothing else.`;

  const subject = await callGeminiAPI(prompt, 50);
  return subject.replace(/^["']|["']$/g, '').trim();
}

export async function queryEmailsWithAI(query, emails) {
  const emailContext = emails.slice(0, 30).map(e => ({
    from: e.from,
    subject: e.subject,
    snippet: e.snippet?.substring(0, 150),
    date: new Date(e.date).toLocaleDateString(),
    categories: e.categories,
    unread: e.unread
  }));
  
  const prompt = `You are an AI email assistant. Answer the user's question based on their emails.

Found ${emails.length} relevant emails:
${JSON.stringify(emailContext, null, 2)}

User's question: ${query}

Instructions:
- Be concise and direct
- If asking for a summary, list the key emails with sender and subject
- If asking about counts, provide the exact number
- Format using HTML: <strong> for emphasis, <ul><li> for lists
- Start with a count like "Found X emails from [sender/category]"
- If no relevant emails found, say so clearly`;

  return callGeminiAPI(prompt, 1024);
}

export function handleLocalQuery(query, emails) {
  const q = query.toLowerCase();
  
  const allCategories = ['urgent', 'important', 'work', 'personal', 'promotions', 'social', 'updates', 'finance', 'newsletters', 'spam'];
  const mentionedCategory = allCategories.find(cat => q.includes(cat));
  
  if (q.includes('how many') || q.includes('count')) {
    if (mentionedCategory) {
      const count = emails.filter(e => e.categories?.includes(mentionedCategory)).length;
      return `You have <strong>${count}</strong> ${mentionedCategory} emails.`;
    } else if (q.includes('unread')) {
      const count = emails.filter(e => e.unread).length;
      return `You have <strong>${count}</strong> unread emails.`;
    } else if (q.includes('today')) {
      const today = new Date().toDateString();
      const count = emails.filter(e => new Date(e.date).toDateString() === today).length;
      return `You received <strong>${count}</strong> emails today.`;
    } else {
      return `You have <strong>${emails.length}</strong> total emails in your inbox.`;
    }
  }
  
  return null;
}
