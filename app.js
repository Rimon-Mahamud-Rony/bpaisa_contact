/**
 * app.js — কন্টাক্ট ম্যানেজমেন্ট সিস্টেমের সব লজিক (jQuery)।
 * ব্যাকএন্ড: Code.gs (Google Apps Script)। নিচের API_URL এ ওয়েব অ্যাপ URL বসান।
 */
//const API_URL = 'PASTE_YOUR_WEB_APP_URL_HERE';
const API_URL = 'https://script.google.com/macros/s/AKfycbwKy7VPGhQ3je-aCLLsMDlFYAn7hq7Jt9XoVGaQRsg-N0v30LtaZsjezs58HEAXRmEU/exec';
const SALT = 'apsap-cms-v1:'; // Code.gs এর SALT এর সাথে মিল থাকতে হবে
const DEL_PHRASE = 'Yes, I am sure to delete this record';
const IN = 'w-full border border-sky-400 bg-white/70 px-3 py-2 outline-none focus:border-cyan-600'; // ইনপুট ক্লাস

// ফর্ম/ভিউয়ের সব ফিল্ড: [কী, লেবেল, বাধ্যতামূলক?]
const RAW = [['name', 'নাম (বাংলা)', 1], ['name_eng', 'Name (English)', 0], ['ap_id_no', 'পরিচিতি নম্বর / ID No.', 1],
  ['designation', 'পদবী (বাংলা)', 1], ['designation_eng', 'Designation (English)', 0],
  ['current_office', 'বর্তমান কর্মস্থল (বাংলা)', 1], ['current_office_eng', 'Current Office (English)', 0],
  ['mobile', 'মোবাইল / Mobile', 1], ['email', 'ইমেইল / Email', 1], ['district', 'নিজ জেলা (বাংলা)', 0],
  ['district_eng', 'District (English)', 0], ['ap_reg_no', 'রেজিস্ট্রেশন নম্বর / Reg. No.', 0],
  ['address', 'স্থায়ী ঠিকানা (বাংলা)', 0], ['address_eng', 'Permanent Address (English)', 0]];

// টেবিল/ডাউনলোডের লজিক্যাল কলাম: k = বাংলা কী, e = ইংরেজি কী (না থাকলে একই)
const FIELDS = [
  { k: 'name', e: 'name_eng', bn: 'নাম', en: 'Name' },
  { k: 'ap_id_no', bn: 'পরিচিতি নম্বর', en: 'ID No.' },
  { k: 'designation', e: 'designation_eng', bn: 'পদবী', en: 'Designation' },
  { k: 'current_office', e: 'current_office_eng', bn: 'বর্তমান কর্মস্থল', en: 'Current Office' },
  { k: 'mobile', bn: 'মোবাইল', en: 'Mobile' },
  { k: 'email', bn: 'ইমেইল', en: 'Email' },
  { k: 'district', e: 'district_eng', bn: 'জেলা', en: 'District' },
  { k: 'ap_reg_no', bn: 'রেজিস্ট্রেশন নম্বর', en: 'Reg. No.' },
  { k: 'address', e: 'address_eng', bn: 'স্থায়ী ঠিকানা', en: 'Address' }];

// ডাউনলোড মডালের থিম ক্লাস: বাংলা = সাদাকালো, English = রেড
const THEME = {
  bn: { panel: 'bg-white text-black border-black', btn: 'bg-black text-white hover:bg-neutral-700' },
  en: { panel: 'bg-red-50 text-red-900 border-red-600', btn: 'bg-red-600 text-white hover:bg-red-700' }
};

let S = { me: null, auth: null, rows: [], lang: 'bn', q: '', delId: null }; // অ্যাপ স্টেট

/* ---------- ইউটিলিটি ---------- */

/** ডেস্ক্রিপশন: HTML এস্কেপ (XSS রোধ)। */
const esc = s => $('<div>').text(s == null ? '' : s).html();

/** ডেস্ক্রিপশন: বাংলা অঙ্ক → ইংরেজি অঙ্ক। */
const bn2en = s => String(s || '').replace(/[০-৯]/g, c => String.fromCharCode(c.charCodeAt(0) - 2486)).trim();

/** ডেস্ক্রিপশন: SALT + টেক্সট এর SHA-256 হ্যাশ (পাসওয়ার্ড কখনো প্লেইন যায় না; HTTPS/localhost লাগবে)। */
async function sha(t) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(SALT + t));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
}

/** ডেস্ক্রিপশন: ডাটা স্বাভাবিক করে — নম্বর ইংরেজিতে, name_eng/district_eng ক্যাপিটাল। */
function norm(d) {
  ['ap_id_no', 'mobile', 'ap_reg_no'].forEach(k => { if (d[k]) d[k] = bn2en(d[k]); });
  ['name_eng', 'district_eng'].forEach(k => { if (d[k]) d[k] = d[k].trim().toUpperCase(); });
  return d;
}

/** ডেস্ক্রিপশন: SweetAlert2 ডিফল্ট — বর্ডার রেডিয়াস জিরো। */
const Sw = Swal.mixin({ customClass: { popup: '!rounded-none', confirmButton: '!rounded-none', cancelButton: '!rounded-none', input: '!rounded-none' } });

/** ডেস্ক্রিপশন: সার্ভারে অ্যাকশন পাঠায়; লোডিং ও এরর অ্যালার্ট দেখায়; ব্যর্থ হলে null ফেরত দেয়। */
async function call(action, data) {
  Sw.fire({ title: 'অপেক্ষা করুন...', allowOutsideClick: false, showConfirmButton: false, didOpen: () => Swal.showLoading() });
  try {
    const r = await $.ajax({ url: API_URL, method: 'POST', contentType: 'text/plain;charset=utf-8', dataType: 'json',
      data: JSON.stringify({ action, auth: S.auth, data: data || {} }) });
    Swal.close();
    if (!r.ok) throw new Error(r.msg);
    return r;
  } catch (e) {
    Swal.close();
    await Sw.fire('ত্রুটি', e.message || 'সার্ভারে সংযোগ করা যায়নি', 'error');
    return null;
  }
}

/** ডেস্ক্রিপশন: মডাল খোলা/বন্ধ করা। */
const openM = id => $(id).removeClass('hidden').addClass('flex');
const closeM = id => $(id).addClass('hidden').removeClass('flex');

/** ডেস্ক্রিপশন: ফিল্ডের মান নেওয়ার শর্টকাট। */
const val = (r, f, lang) => (lang === 'bn' ? r[f.k] : r[f.e || f.k]) || '';

/* ---------- রেন্ডার ---------- */

/** ডেস্ক্রিপশন: লেবেল: মান জোড়ার তালিকা (প্রোফাইল ও ভিউ মডালে)। */
function dlList(r, extra) {
  const items = (extra ? [['ID', 'ID'], ['user_type', 'User Type']] : []).concat(RAW.map(f => [f[0], f[1]]));
  return items.map(([k, l]) => `<div><dt class="text-xs text-cyan-800">${l}</dt><dd class="font-bold break-words">${esc(r[k]) || '—'}</dd></div>`).join('');
}

/** ডেস্ক্রিপশন: পুরো পেজ আবার আঁকে — হেডার, প্রোফাইল, টেবিল। */
function render() {
  const on = !!S.me, adm = on && S.me.user_type === 'admin', L = S.lang;
  // ভাষা ট্যাবের সক্রিয় স্টাইল
  $('.tab').each(function () { $(this).toggleClass('bg-cyan-600 text-white', $(this).data('lang') === L); });
  $('#b-login').toggleClass('hidden', on); $('#b-logout').toggleClass('hidden', !on);
  $('#who').text(on ? (S.me.name || S.me.name_eng) : '');
  $('#profile,#dash').toggleClass('hidden', !on); $('#hint').toggleClass('hidden', on);
  if (!on) return;
  $('#profile-body').html(dlList(S.me, true));

  const th = f => `<th class="px-3 py-2 font-bold whitespace-nowrap">${f}</th>`;
  $('#thead').html('<tr>' + FIELDS.map(f => th(f[L])).join('') + th(L === 'bn' ? 'একশন' : 'Action') + '</tr>');

  const q = S.q.toLowerCase();
  const list = S.rows.filter(r => !q || FIELDS.some(f => val(r, f, L).toLowerCase().includes(q)));
  const act = r => `<button data-view="${esc(r.ID)}" class="underline text-cyan-800 hover:text-cyan-950">${L === 'bn' ? 'দেখুন' : 'View'}</button>` +
    (adm ? ` <button data-reset="${esc(r.ID)}" class="underline text-amber-700 ml-2">${L === 'bn' ? 'পাসওয়ার্ড রিসেট' : 'Reset password'}</button>` +
      ` <button data-del="${esc(r.ID)}" class="underline text-red-700 ml-2">${L === 'bn' ? 'ডিলিট' : 'Delete'}</button>` : '');
  $('#tbody').html(list.length ? list.map(r => '<tr class="border-b border-sky-200 hover:bg-white/50">' +
    FIELDS.map(f => `<td class="px-3 py-2 align-top">${esc(val(r, f, L))}</td>`).join('') +
    `<td class="px-3 py-2 align-top whitespace-nowrap">${act(r)}</td></tr>`).join('')
    : `<tr><td colspan="${FIELDS.length + 1}" class="px-3 py-6 text-center">No data</td></tr>`);
}

/** ডেস্ক্রিপশন: সার্ভার থেকে সব রো এনে নিজের তথ্য রিফ্রেশ করে রেন্ডার করে। */
async function loadAll() {
  const r = await call('list'); if (!r) return;
  S.rows = r.rows; S.me = S.rows.find(x => x.ID === S.me.ID) || S.me; render();
}

/* ---------- লগিন / লগআউট ---------- */

/** ডেস্ক্রিপশন: লগিন ফর্ম সাবমিট — মোবাইল + পরিচিতি নম্বর + হ্যাশ পাসওয়ার্ড যাচাই। */
$('#f-login').on('submit', async e => {
  e.preventDefault();
  S.auth = { mobile: bn2en($('#l-mobile').val()), ap_id_no: bn2en($('#l-ap').val()), pass: await sha($('#l-pass').val()) };
  const r = await call('login');
  if (!r) { S.auth = null; return; }
  S.me = r.user; sessionStorage.setItem('auth', JSON.stringify(S.auth));
  closeM('#m-login'); $('#f-login')[0].reset(); await loadAll();
});

/** ডেস্ক্রিপশন: লগআউট — সেশন মুছে স্টেট রিসেট। */
$('#b-logout').on('click', () => {
  sessionStorage.removeItem('auth'); S.me = S.auth = null; S.rows = []; render(); openM('#m-login');
});
$('#b-login').on('click', () => openM('#m-login'));

/* ---------- ড্যাশবোর্ড ইভেন্ট ---------- */

/** ডেস্ক্রিপশন: ভাষা ট্যাব ও সার্চ। */
$('.tab').on('click', function () { S.lang = $(this).data('lang'); render(); });
$('#q').on('input', function () { S.q = this.value; render(); });

/** ডেস্ক্রিপশন: যেকোনো মডালের ✕/বাতিল বাটনে বন্ধ। */
$(document).on('click', '[data-close]', function () { closeM('#' + $(this).closest('.modal').attr('id')); });

/** ডেস্ক্রিপশন: ভিউ বাটন — রেকর্ডের সব তথ্য মডালে। */
$(document).on('click', '[data-view]', function () {
  const r = S.rows.find(x => x.ID === String($(this).data('view')));
  $('#view-body').html(dlList(r, true)); openM('#m-view');
});

/** ডেস্ক্রিপশন: (এডমিন) পাসওয়ার্ড রিসেট — নিশ্চিতকরণের পর ডিফল্ট পাসওয়ার্ড/পরিচিতি নম্বর/মোবাইল সেট। */
$(document).on('click', '[data-reset]', async function () {
  const id = String($(this).data('reset'));
  const c = await Sw.fire({ title: 'রিসেট করতে চান?', text: 'পাসওয়ার্ড, পরিচিতি নম্বর ও মোবাইল ডিফল্টে ফিরে যাবে।', icon: 'warning', showCancelButton: true, confirmButtonText: 'হ্যাঁ, রিসেট', cancelButtonText: 'না' });
  if (!c.isConfirmed) return;
  if (await call('reset', { id })) { await Sw.fire('সফল', 'রিসেট সম্পন্ন হয়েছে', 'success'); await loadAll(); }
});

/** ডেস্ক্রিপশন: (এডমিন) ডিলিট বাটন — নিশ্চিতকরণ মডাল খোলে। */
$(document).on('click', '[data-del]', function () {
  S.delId = String($(this).data('del')); $('#d-input').val(''); $('#d-ok').prop('disabled', true); openM('#m-del');
});

/** ডেস্ক্রিপশন: ডিলিট ইনপুটে পেস্ট/ড্রপ/রাইট-ক্লিক বন্ধ; হুবহু বাক্য মিললে বাটন চালু। */
$('#d-input').on('paste drop contextmenu cut copy', e => e.preventDefault())
  .on('input', function () { $('#d-ok').prop('disabled', this.value !== DEL_PHRASE); });

/** ডেস্ক্রিপশন: ডিলিট সাবমিট (বাক্য আবার যাচাই করে সার্ভারে পাঠায়)। */
$('#f-del').on('submit', async e => {
  e.preventDefault();
  if ($('#d-input').val() !== DEL_PHRASE) return;
  closeM('#m-del');
  if (await call('delete', { id: S.delId })) { await Sw.fire('সফল', 'রেকর্ড ডিলিট হয়েছে', 'success'); await loadAll(); }
});

/* ---------- প্রোফাইল আপডেট ও পাসওয়ার্ড ---------- */

/** ডেস্ক্রিপশন: এডিট মডাল খুলে বর্তমান তথ্য দিয়ে ফর্ম ভরে (মেন্ডাটরিতে *)। */
$('#b-edit').on('click', () => {
  $('#edit-fields').html(RAW.map(([k, l, req]) => `<label class="block"><span class="text-xs">${l}${req ? ' *' : ''}</span>
    <input name="${k}" value="${esc(S.me[k])}" ${['name_eng', 'district_eng'].includes(k) ? 'data-up' : ''} class="${IN}"></label>`).join(''));
  openM('#m-edit');
});
/** ডেস্ক্রিপশন: ইংরেজি নাম/জেলা টাইপ করার সময়ই ক্যাপিটাল হয়। */
$(document).on('input', '[data-up]', function () { this.value = this.value.toUpperCase(); });

/** ডেস্ক্রিপশন: এডিট সাবমিট — যাচাই, স্বাভাবিকীকরণ, সেভ, সেশন আপডেট ও সুইট এলার্ট। */
$('#f-edit').on('submit', async e => {
  e.preventDefault();
  const d = {}; RAW.forEach(([k]) => d[k] = String($(`#f-edit [name=${k}]`).val()).trim());
  const miss = RAW.filter(f => f[2] && !d[f[0]]);
  if (miss.length) return Sw.fire('অসম্পূর্ণ', 'বাধ্যতামূলক ঘর: ' + miss.map(f => f[1]).join(', '), 'warning');
  if (!/^\S+@\S+\.\S+$/.test(d.email)) return Sw.fire('ভুল ইমেইল', 'সঠিক ইমেইল দিন', 'warning');
  const r = await call('update', norm(d)); if (!r) return;
  S.me = r.user; S.auth.mobile = r.user.mobile; S.auth.ap_id_no = r.user.ap_id_no;
  sessionStorage.setItem('auth', JSON.stringify(S.auth));
  closeM('#m-edit'); await Sw.fire('সফল', 'তথ্য আপডেট হয়েছে', 'success'); await loadAll();
});

$('#b-pass').on('click', () => openM('#m-pass'));
/** ডেস্ক্রিপশন: পাসওয়ার্ড পরিবর্তন — মিল ও দৈর্ঘ্য (সর্বনিম্ন ৫) যাচাই করে হ্যাশ পাঠায়। */
$('#f-pass').on('submit', async e => {
  e.preventDefault();
  const a = $('#p-new').val(), b = $('#p-new2').val();
  if (a.length < 5) return Sw.fire('দুর্বল পাসওয়ার্ড', 'কমপক্ষে ৫ অক্ষর দিন', 'warning');
  if (a !== b) return Sw.fire('মিলছে না', 'দুই পাসওয়ার্ড এক নয়', 'error');
  const h = await sha(a);
  if (!(await call('password', { newPass: h }))) return;
  S.auth.pass = h; sessionStorage.setItem('auth', JSON.stringify(S.auth));
  closeM('#m-pass'); $('#f-pass')[0].reset(); Sw.fire('সফল', 'পাসওয়ার্ড পরিবর্তন হয়েছে', 'success');
});

/* ---------- ডাউনলোড (Excel / PDF) ---------- */

const dlLang = () => $('[name=dl-lang]:checked').val();

/** ডেস্ক্রিপশন: নির্বাচিত ভাষা অনুযায়ী মডালের থিম (বাংলা=সাদাকালো, English=রেড) ও লেবেল বদলায়। */
function dlTheme() {
  const L = dlLang(), other = L === 'bn' ? 'en' : 'bn';
  $('#dl-panel').removeClass(THEME[other].panel).addClass(THEME[L].panel);
  $('.dl-btn').removeClass(THEME[other].btn).addClass(THEME[L].btn);
  $('#dl-title').text(L === 'bn' ? 'ডাউনলোড' : 'Download');
  $('#dl-all-t').text(L === 'bn' ? 'সব কলাম' : 'All columns');
  $('#dl-cols').html(FIELDS.map(f => `<label class="flex items-center gap-2"><input type="checkbox" class="dl-c" value="${f.k}" ${$('#dl-all').prop('checked') ? 'checked' : ''}> ${f[L]}</label>`).join(''));
}
$('#b-dl').on('click', () => { $('[name=dl-lang][value=' + S.lang + ']').prop('checked', true); $('#dl-all').prop('checked', true); dlTheme(); openM('#m-dl'); });
$('[name=dl-lang]').on('change', dlTheme);
$('#dl-all').on('change', function () { $('.dl-c').prop('checked', this.checked); });
$(document).on('change', '.dl-c', function () { $('#dl-all').prop('checked', $('.dl-c:not(:checked)').length === 0); });

/** ডেস্ক্রিপশন: নির্বাচিত কলাম/ভাষা অনুযায়ী হেডার ও ডাটা রো তৈরি। */
function dlData() {
  const L = dlLang(), ks = $('.dl-c:checked').map((_, x) => x.value).get(), fs = FIELDS.filter(f => ks.includes(f.k));
  if (!fs.length) { Sw.fire('কলাম নির্বাচন করুন', 'কমপক্ষে একটি কলাম বেছে নিন', 'warning'); return null; }
  return { head: fs.map(f => f[L]), body: S.rows.map(r => fs.map(f => val(r, f, L))) };
}

/** ডেস্ক্রিপশন: Excel (.xlsx) ডাউনলোড (SheetJS)। */
$('#dl-xlsx').on('click', () => {
  const d = dlData(); if (!d) return;
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([d.head, ...d.body]), 'Contacts');
  XLSX.writeFile(wb, 'contacts-' + dlLang() + '.xlsx');
  Sw.fire('সফল', 'Excel ডাউনলোড শুরু হয়েছে', 'success');
});

/** ডেস্ক্রিপশন: PDF ডাউনলোড — HTML টেবিল ছবি করে (বাংলা ফন্ট ঠিক থাকে) A4 ল্যান্ডস্কেপে সেভ (html2pdf)। */
$('#dl-pdf').on('click', async () => {
  const d = dlData(); if (!d) return;
  const el = $(`<div class="fixed left-0 top-0 -z-50 w-[1100px] bg-white text-black p-4 font-sans">
    <table class="w-full text-xs border-collapse"><thead><tr>${d.head.map(h => `<th class="border border-black px-2 py-1 bg-neutral-200 text-left">${esc(h)}</th>`).join('')}</tr></thead>
    <tbody>${d.body.map(r => '<tr>' + r.map(c => `<td class="border border-black px-2 py-1 align-top">${esc(c)}</td>`).join('') + '</tr>').join('')}</tbody></table></div>`).appendTo('body');
  try {
    await html2pdf().set({ margin: 8, filename: 'contacts-' + dlLang() + '.pdf', html2canvas: { scale: 2 }, jsPDF: { orientation: 'landscape', format: 'a4' } }).from(el[0]).save();
    Sw.fire('সফল', 'PDF ডাউনলোড শুরু হয়েছে', 'success');
  } finally { el.remove(); }
});

/* ---------- শুরু ---------- */

/** ডেস্ক্রিপশন: পেজ লোডে সেভ করা সেশন থাকলে অটো লগিন, নইলে লগিন মডাল। */
(async function init() {
  render();
  const s = sessionStorage.getItem('auth');
  if (s) {
    S.auth = JSON.parse(s);
    const r = await call('login');
    if (r) { S.me = r.user; return loadAll(); }
    S.auth = null; sessionStorage.removeItem('auth');
  }
  openM('#m-login');
})();
