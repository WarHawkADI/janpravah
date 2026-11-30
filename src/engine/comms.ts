/**
 * Multilingual crowd communications. Each prescribed lever comes with broadcast-ready text for
 * PA speakers, variable-message signs, the pilgrim app and geo-fenced cell broadcast.
 * Languages: Hindi, English, Marathi, Gujarati (largest Simhastha pilgrim groups).
 */
import type { Action } from './planner';

export type Lang = 'hi' | 'en' | 'mr' | 'gu';
export const LANGS: { id: Lang; label: string; voice: string }[] = [
  { id: 'hi', label: 'हिन्दी', voice: 'hi-IN' },
  { id: 'en', label: 'English', voice: 'en-IN' },
  { id: 'mr', label: 'मराठी', voice: 'mr-IN' },
  { id: 'gu', label: 'ગુજરાતી', voice: 'gu-IN' },
];

export interface Message {
  actionId: string;
  audience: string;
  channel: string;
  text: Record<Lang, string>;
}

export function messagesFor(actions: Action[], opts: { waitMin: number }): Message[] {
  const m = Math.max(3, Math.round(opts.waitMin));
  const out: Message[] = [];
  for (const a of actions) {
    if (a.lever === 'meter' && a.on) {
      const pen = a.id.endsWith('G1') ? 'H1' : 'H2';
      out.push({
        actionId: a.id,
        audience: `Pilgrims at ${a.id.replace('meter-', '')} / Holding Pen ${pen}`,
        channel: 'PA speakers · VMS board',
        text: {
          hi: `प्रिय श्रद्धालुओं, राम घाट का मार्ग अभी भीड़भाड़ वाला है। कृपया होल्डिंग क्षेत्र ${pen} में प्रतीक्षा करें — लगभग ${m} मिनट में आपको छोटे समूहों में आगे भेजा जाएगा। पीने का पानी और शौचालय उपलब्ध हैं।`,
          en: `Dear pilgrims, the path to Ram Ghat is crowded. Please wait in Holding Area ${pen} — you will be released in small groups within about ${m} minutes. Drinking water and toilets are available.`,
          mr: `प्रिय भाविकांनो, राम घाटाकडे जाणाऱ्या मार्गावर सध्या मोठी गर्दी आहे. कृपया होल्डिंग क्षेत्र ${pen} मध्ये थांबा — सुमारे ${m} मिनिटांत तुम्हाला लहान गटांमध्ये पुढे सोडले जाईल. पिण्याचे पाणी आणि स्वच्छतागृहे उपलब्ध आहेत.`,
          gu: `પ્રિય શ્રદ્ધાળુઓ, રામ ઘાટ તરફના માર્ગ પર હાલ ભારે ભીડ છે. કૃપા કરીને હોલ્ડિંગ વિસ્તાર ${pen} માં રાહ જુઓ — લગભગ ${m} મિનિટમાં તમને નાના જૂથોમાં આગળ મોકલવામાં આવશે. પીવાનું પાણી અને શૌચાલય ઉપલબ્ધ છે.`,
        },
      });
    }
    if (a.lever === 'divert' && a.on) {
      out.push({
        actionId: a.id,
        audience: 'Pilgrims approaching Harsiddhi Marg (geo-fenced, 1.5 km)',
        channel: 'App push · Cell broadcast · VMS',
        text: {
          hi: `राम घाट पर क्षमता पूरी है। कम भीड़ वाले नरसिंह घाट या नए पश्चिम घाट पर जाएँ — वही पवित्र क्षिप्रा, केवल 6 मिनट दूर। हरे संकेतों का पालन करें। जय महाकाल!`,
          en: `Ram Ghat is at capacity. Please take the less crowded Narsingh Ghat or New West Ghat — the same holy Shipra, just 6 minutes away. Follow the green signs. Jai Mahakal!`,
          mr: `राम घाटाची क्षमता पूर्ण झाली आहे. कमी गर्दीच्या नरसिंह घाट किंवा नवीन पश्चिम घाटावर जा — तीच पवित्र क्षिप्रा, फक्त 6 मिनिटांवर. हिरव्या फलकांचे अनुसरण करा. जय महाकाल!`,
          gu: `રામ ઘાટની ક્ષમતા પૂર્ણ થઈ ગઈ છે. ઓછી ભીડવાળા નરસિંહ ઘાટ અથવા નવા પશ્ચિમ ઘાટ પર જાઓ — એ જ પવિત્ર ક્ષિપ્રા, ફક્ત 6 મિનિટ દૂર. લીલા સંકેતોને અનુસરો. જય મહાકાલ!`,
        },
      });
    }
    if (a.lever === 'e3' && a.on) {
      out.push({
        actionId: a.id,
        audience: 'Pilgrims leaving Ram Ghat',
        channel: 'PA speakers · Ghat volunteers',
        text: {
          hi: `निकास मार्ग E3 अब खुल गया है। राम घाट से लौटने वाले श्रद्धालु कृपया E3 से हरसिद्धि चौक की ओर जाएँ। आने वाले रास्ते पर वापस न लौटें।`,
          en: `Return Lane E3 is now open. Pilgrims leaving Ram Ghat, please exit through E3 towards Harsiddhi Chowk. Do not walk back against the incoming crowd.`,
          mr: `निर्गमन मार्ग E3 आता खुला आहे. राम घाटावरून परतणाऱ्या भाविकांनी कृपया E3 मार्गे हरसिद्धी चौकाकडे जावे. येणाऱ्या गर्दीच्या विरुद्ध दिशेने चालू नका.`,
          gu: `નિર્ગમન માર્ગ E3 હવે ખુલ્લો છે. રામ ઘાટથી પરત ફરતા શ્રદ્ધાળુઓ કૃપા કરીને E3 માર્ગે હરસિદ્ધિ ચોક તરફ જાય. આવતી ભીડની વિરુદ્ધ દિશામાં ન ચાલો.`,
        },
      });
    }
    if (a.lever === 'quick' && a.on) {
      out.push({
        actionId: a.id,
        audience: 'Bathers at Ram, Narsingh & West ghats',
        channel: 'PA speakers',
        text: {
          hi: `हर हर महादेव! कृपया 2 मिनट में स्नान पूर्ण करें और सीढ़ियों से ऊपर निकलें, ताकि पीछे खड़े श्रद्धालु भी स्नान कर सकें।`,
          en: `Har Har Mahadev! Please complete your holy dip in 2 minutes and move up the steps, so that devotees waiting behind you can also bathe.`,
          mr: `हर हर महादेव! कृपया 2 मिनिटांत स्नान पूर्ण करा आणि पायऱ्यांवरून वर या, जेणेकरून मागे थांबलेल्या भाविकांनाही स्नान करता येईल.`,
          gu: `હર હર મહાદેવ! કૃપા કરીને 2 મિનિટમાં સ્નાન પૂર્ણ કરો અને પગથિયાં પરથી ઉપર આવો, જેથી પાછળ ઊભેલા શ્રદ્ધાળુઓ પણ સ્નાન કરી શકે.`,
        },
      });
    }
  }
  return out;
}
