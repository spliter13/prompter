// Aplikacja Claude na telefon nie przekazuje stronom mikrofonu ani kamery, choć sama ma na nie zgodę.
// Tam prompter jedzie stałym tempem i nie pokazuje przycisków, które nie mogą zadziałać.
const ua = navigator.userAgent || '', touch = navigator.maxTouchPoints > 0;
const apple = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
let refused = false;
export const inClaudeApp = () => !!window.claude && touch && (/; wv\)/.test(ua) || (apple && !/Safari\//.test(ua)));
export const noDevices = () => refused || inClaudeApp();
export const refuse = () => { if (window.claude && touch) refused = true; return noDevices(); };
export const APP_NOTE = 'Aplikacja Claude nie daje stronom mikrofonu, dlatego tekst jedzie tu stałym tempem.';
