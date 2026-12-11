import axios from 'axios';
import * as cheerio from 'cheerio';

export interface PultopForecast {
    postId: number;
    kind: 'up' | 'down' | 'flat';
    amount?: number;
}

const tashkentDay = (d: Date): string =>
    d.toLocaleDateString('en-CA', { timeZone: 'Asia/Tashkent' });

function parseForecastText(postId: number, raw: string): PultopForecast {
    const text = raw.replace(/[  ]/g, ' ');

    const isUp = /повышени/i.test(text);
    const isDown = /(снижени|понижени)/i.test(text);

    if (isUp !== isDown) {
        const m = /на\s*[🔺🔻]?\s*[+\-−]?\s*(\d+(?:[.,]\d+)?)\s*сум/u.exec(text);
        const amount = m ? Number(m[1].replace(',', '.')) : NaN;
        if (!Number.isFinite(amount) || amount <= 0) {
            throw new Error(`pultop: ${postId}-post summasini o'qib bo'lmadi`);
        }
        return { postId, kind: isUp ? 'up' : 'down', amount };
    }

    if (
        !isUp &&
        /значительных\s+изменений[\s\S]*не\s+ожидается/i.test(text)
    ) {
        return { postId, kind: 'flat' };
    }

    throw new Error(`pultop: ${postId}-post prognozini tushunib bo'lmadi`);
}

/**
 * Sahifa HTML'idan bugungi (Toshkent) ertalabki prognozni ajratadi.
 * Xabarlar umuman topilmasa — xato (sahifa buzilgan). Bugungi prognoz yo'q
 * bo'lsa — null. Bor, lekin o'qib bo'lmasa — xato.
 */
export function parsePultopForecast(
    html: string,
    now: Date = new Date(),
): PultopForecast | null {
    const $ = cheerio.load(html);
    const messages = $('.tgme_widget_message[data-post]');

    if (messages.length === 0) {
        throw new Error("pultop: sahifada birorta ham xabar topilmadi");
    }

    const today = tashkentDay(now);
    const candidates: { postId: number; text: string }[] = [];

    messages.each((_, el) => {
        const msg = $(el);
        const postId = Number(
            (msg.attr('data-post') ?? '').split('/').pop(),
        );
        const datetime = msg.find('time[datetime]').first().attr('datetime');
        const textEl = msg.find('.tgme_widget_message_text').first();

        if (!Number.isFinite(postId) || !datetime || textEl.length === 0) {
            return;
        }

        const posted = new Date(datetime);
        if (Number.isNaN(posted.getTime()) || tashkentDay(posted) !== today) {
            return;
        }

        textEl.find('br').replaceWith('\n');
        const text = textEl.text();

        if (!text.includes('ПРОГНОЗ') || /Обновление/i.test(text)) return;

        candidates.push({ postId, text });
    });

    if (candidates.length === 0) return null;

    const first = candidates.reduce((a, b) => (b.postId < a.postId ? b : a));
    return parseForecastText(first.postId, first.text);
}

export async function fetchPultopForecast(): Promise<PultopForecast | null> {
    const { data } = await axios.get<string>('https://t.me/s/pul_top_uzb', {
        headers: { 'User-Agent': 'Mozilla/5.0' },
        timeout: 15_000,
        responseType: 'text',
    });

    return parsePultopForecast(data);
}
