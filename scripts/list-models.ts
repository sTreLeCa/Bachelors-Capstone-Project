import { config } from 'dotenv';
config({ path: 'apps/admin-dashboard/.env.local' });

async function checkModels() {
  const key = process.env['GEMINI_API_KEY'];
  if (!key) {
    console.error('API გასაღები ვერ მოიძებნა!');
    return;
  }

  try {
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${key}`);
    const data = await response.json();

    if (data.error) {
      console.error('API Error:', data.error.message);
      return;
    }

    console.log('\n=== ხელმისაწვდომი Embedding მოდელები შენი გასაღებისთვის ===\n');
    
    // ვფილტრავთ მხოლოდ იმ მოდელებს, რომლებსაც ტექსტის ვექტორად გადაქცევა (embedContent) შეუძლიათ
    const embedModels = data.models.filter((m: any) => 
      m.supportedGenerationMethods?.includes('embedContent')
    );

    embedModels.forEach((m: any) => {
      console.log(`🔹 მოდელის სახელი: ${m.name.replace('models/', '')}`);
      console.log(`   აღწერა: ${m.description}\n`);
    });

  } catch (err) {
    console.error('ქსელის შეცდომა:', err);
  }
}

checkModels();