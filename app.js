/**
 * app.js — কন্টাক্ট ম্যানেজমেন্ট সিস্টেমের সব লজিক (jQuery)।
 * ব্যাকএন্ড: Code.gs (Google Apps Script)। নিচের API_URL এ ওয়েব অ্যাপ URL বসান।
 */
const API_URL = 'https://script.google.com/macros/s/AKfycbwKy7VPGhQ3je-aCLLsMDlFYAn7hq7Jt9XoVGaQRsg-N0v30LtaZsjezs58HEAXRmEU/exec';
// https://script.google.com/macros/s/AKfycbwKy7VPGhQ3je-aCLLsMDlFYAn7hq7Jt9XoVGaQRsg-N0v30LtaZsjezs58HEAXRmEU/exec
const SALT = 'apsap-cms-v1:'; // Code.gs এর SALT এর সাথে মিল থাকতে হবে
const DEL_PHRASE = 'Yes, I am sure to delete this profile';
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
  bn: { panel: 'bg-gradient-to-br from-white to-neutral-300 text-black border-black', btn: 'bg-gradient-to-r from-black to-neutral-600 text-white' },
  en: { panel: 'bg-gradient-to-br from-red-50 to-red-200 text-red-900 border-red-600', btn: 'bg-gradient-to-r from-red-600 to-rose-500 text-white' }
};

let S = { me: null, auth: null, rows: [], lang: 'bn', q: '', delId: null, dir: 'asc' }; // অ্যাপ স্টেট

/* ---------- ইউটিলিটি ---------- */

/** ডেস্ক্রিপশন: HTML এস্কেপ (XSS রোধ)। */
const esc = s => $('<div>').text(s == null ? '' : s).html();

/** ডেস্ক্রিপশন: বাংলা অঙ্ক → ইংরেজি অঙ্ক। */
const bn2en = s => String(s || '').replace(/[০-৯]/g, c => String.fromCharCode(c.charCodeAt(0) - 2486)).trim();

/** ডেস্ক্রিপশন: ইংরেজি অঙ্ক → বাংলা অঙ্ক (বাংলা ট্যাবে মোবাইল/পরিচিতি/রেজিস্ট্রেশন নম্বর দেখানোর জন্য)। */
const en2bn = s => String(s || '').replace(/[0-9]/g, d => '০১২৩৪৫৬৭৮৯'[d]);
const NUM_KEYS = ['ap_id_no', 'mobile', 'ap_reg_no'];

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
const val = (r, f, lang) => {
  const v = (lang === 'bn' ? r[f.k] : r[f.e || f.k]) || '';
  return lang === 'bn' && NUM_KEYS.includes(f.k) ? en2bn(v) : v; // বাংলা ট্যাবে নম্বর বাংলা অঙ্কে
};

/* ---------- রেন্ডার ---------- */

/** ডেস্ক্রিপশন: লেবেল: মান জোড়ার তালিকা (প্রোফাইল ও ভিউ মডালে)। */
function dlList(r, extra) {
  const items = (extra ? [['ID', 'ID'], ['user_type', 'User Type']] : []).concat(RAW.map(f => [f[0], f[1]]));
  return items.map(([k, l]) => `<div><dt class="text-xs text-cyan-800">${l}</dt><dd class="font-bold break-words">${esc(r[k]) || '—'}</dd></div>`).join('');
}

/** ডেস্ক্রিপশন: পরিচিতি নম্বর অনুযায়ী সাজানো রো (S.dir: asc = ছোট→বড়, desc = বড়→ছোট)।
 *  সংখ্যা হিসেবে তুলনা হয়; ফাঁকা নম্বর সবসময় শেষে। টেবিল, Excel ও PDF তিনটিই এটি ব্যবহার করে। */
function sortedRows() {
  const d = S.dir === 'asc' ? 1 : -1;
  return [...S.rows].sort((a, b) => !a.ap_id_no ? 1 : !b.ap_id_no ? -1 : d * a.ap_id_no.localeCompare(b.ap_id_no, undefined, { numeric: true }));
}

/** ডেস্ক্রিপশন: পুরো পেজ আবার আঁকে — হেডার, প্রোফাইল, টেবিল (পরিচিতি নম্বরে সর্ট করা, বামে ক্রম কলামসহ)। */
function render() {
  const on = !!S.me, adm = on && S.me.user_type === 'admin', L = S.lang;
  // ভাষা ট্যাবের সক্রিয় স্টাইল
  $('.tab').each(function () { $(this).toggleClass('bg-gradient-to-r from-cyan-500 to-sky-600 text-white', $(this).data('lang') === L); });
  $('#b-login').toggleClass('hidden', on); $('#b-logout').toggleClass('hidden', !on);
  $('#who').text(on ? (S.me.name || S.me.name_eng || S.me.mobile) : '');
  $('#profile,#dash').toggleClass('hidden', !on); $('#hint').toggleClass('hidden', on);
  if (!on) return;
  $('#profile-body').html(dlList(S.me, true));

  // সর্টযোগ্য হেডার: ক্লিকে asc ↔ desc; ↑ = ছোট থেকে বড়, ↓ = বড় থেকে ছোট
  const thSort = f => `<th class="px-3 py-2 font-bold whitespace-nowrap"><button data-sort title="Sort" class="flex items-center gap-1 font-bold hover:underline">${f}<span class="text-base leading-none">${S.dir === 'asc' ? '↑' : '↓'}</span></button></th>`;
  const th = f => `<th class="px-3 py-2 font-bold whitespace-nowrap">${f}</th>`;
  $('#thead').html('<tr>' + th(L === 'bn' ? 'ক্রম' : 'SL') + FIELDS.map(f => f.k === 'ap_id_no' ? thSort(f[L]) : th(f[L])).join('') + th(L === 'bn' ? 'একশন' : 'Action') + '</tr>');

  const q = S.q.toLowerCase();
  const q2 = bn2en(q); // বাংলা/ইংরেজি দুই অঙ্কেই সার্চ চলবে
  const list = sortedRows().filter(r => !q || FIELDS.some(f => { const h = (val(r, f, L) + ' ' + (r[f.k] || '')).toLowerCase(); return h.includes(q) || h.includes(q2); }));
  const act = r => `<button data-view="${esc(r.ID)}" class="underline text-cyan-800 hover:text-cyan-950">${L === 'bn' ? 'দেখুন' : 'View'}</button>` +
    (adm ? ` <button data-reset="${esc(r.ID)}" class="underline text-amber-700 ml-2">${L === 'bn' ? 'পাসওয়ার্ড রিসেট' : 'Reset password'}</button>` +
      ` <button data-del="${esc(r.ID)}" class="underline text-red-700 ml-2">${L === 'bn' ? 'ডিলিট' : 'Delete'}</button>` : '');
  $('#tbody').html(list.length ? list.map((r, i) => '<tr class="border-b border-sky-200 hover:bg-white/50">' +
    `<td class="px-3 py-2 align-top whitespace-nowrap">${L === 'bn' ? en2bn(i + 1) : i + 1}</td>` + // ক্রম (শুধু ওয়েব পেজে)
    FIELDS.map(f => `<td class="px-3 py-2 align-top">${esc(val(r, f, L))}</td>`).join('') +
    `<td class="px-3 py-2 align-top whitespace-nowrap">${act(r)}</td></tr>`).join('')
    : `<tr><td colspan="${FIELDS.length + 2}" class="px-3 py-6 text-center">No data</td></tr>`);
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

/* ---------- ইউজার রেজিস্ট্রেশন ---------- */

/** ডেস্ক্রিপশন: লগিন ↔ রেজিস্ট্রেশন মডাল বদলানো। */
$('#b-to-reg').on('click', () => { closeM('#m-login'); openM('#m-reg'); });
$('#b-to-login').on('click', () => { closeM('#m-reg'); openM('#m-login'); });

/** ডেস্ক্রিপশন: রেজিস্ট্রেশন — মোবাইল (০১XXXXXXXXX), পরিচিতি নম্বর, পাসওয়ার্ড (সর্বনিম্ন ৫, মিল থাকতে হবে) যাচাই।
 *  সফল হলে অটো লগিন হয় এবং বাকি বাধ্যতামূলক তথ্য দিতে প্রোফাইল এডিট মডাল খোলে। */
$('#f-reg').on('submit', async e => {
  e.preventDefault();
  const mobile = bn2en($('#r-mobile').val()), ap = bn2en($('#r-ap').val()), a = $('#r-pass').val(), b = $('#r-pass2').val();
  if (!/^01\d{9}$/.test(mobile)) return Sw.fire('ভুল মোবাইল নম্বর', '১১ digit এর নম্বর দিন (যেমন 01XXXXXXXXX)', 'warning');
  if (a.length < 5) return Sw.fire('দুর্বল পাসওয়ার্ড', 'কমপক্ষে ৫ অক্ষর দিন', 'warning');
  if (a !== b) return Sw.fire('মিলছে না', 'দুই পাসওয়ার্ড এক নয়', 'error');
  const h = await sha(a);
  const r = await call('register', { mobile, ap_id_no: ap, pass: h }); if (!r) return;
  S.auth = { mobile, ap_id_no: ap, pass: h }; S.me = r.user; sessionStorage.setItem('auth', JSON.stringify(S.auth));
  closeM('#m-reg'); $('#f-reg')[0].reset();
  await Sw.fire('সফল', 'রেজিস্ট্রেশন সম্পন্ন! এখন বাকি তথ্য পূরণ করুন।', 'success');
  await loadAll(); $('#b-edit').trigger('click');
});

/* ---------- ড্যাশবোর্ড ইভেন্ট ---------- */

/** ডেস্ক্রিপশন: পরিচিতি নম্বরের হেডারে ক্লিক করলে সর্টের দিক উল্টে যায়। */
$(document).on('click', '[data-sort]', () => { S.dir = S.dir === 'asc' ? 'desc' : 'asc'; render(); });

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
  return { head: fs.map(f => f[L]), body: sortedRows().map(r => fs.map(f => val(r, f, L))) };
}

/** ডেস্ক্রিপশন: Excel (.xlsx) ডাউনলোড (SheetJS)। */
$('#dl-xlsx').on('click', () => {
  const d = dlData(); if (!d) return;
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([d.head, ...d.body]), 'Contacts');
  XLSX.writeFile(wb, 'contacts-' + dlLang() + '.xlsx');
  Sw.fire('সফল', 'Excel ডাউনলোড শুরু হয়েছে', 'success');
});

/* ---------- PDF হেডিং সেটিং ---------- */
const AL = { left: 'text-left', center: 'text-center', right: 'text-right' }; // জাস্টিফিকেশন (শুধু এই তিনটি অনুমোদিত)
const HI = 'w-full border border-current bg-transparent px-2 py-1';           // হেডিং ইনপুটের ক্লাস

/** ডেস্ক্রিপশন: ডাউনলোড মডালে ৪টি হেডিং সারি তৈরি করে; আগের সেভ করা সেটিং (localStorage) থাকলে বসায়।
 *  প্রতি সারি: ফিল্ড লেখা, ভ্যালু লেখা, ফিল্ড রং, ভ্যালু রং, ফন্ট সাইজ (px), জাস্টিফিকেশন। */
function initHead() {
  let saved = []; try { saved = JSON.parse(localStorage.getItem('pdfHead') || '[]'); } catch (e) { }
  const def = [18, 14, 12, 12];
  $('#dl-head').html([0, 1, 2, 3].map(i => {
    const h = saved[i] || {};
    return `<div class="hd-row border border-current p-2 space-y-2">
      <div class="grid grid-cols-2 gap-2">
        <input class="hd-f ${HI}" placeholder="Field ${i + 1}" value="${esc(h.f)}">
        <input class="hd-v ${HI}" placeholder="Value ${i + 1}" value="${esc(h.v)}"></div>
      <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs items-end">
        <label>Field color<input type="color" class="hd-fc ${HI} h-8 p-0" value="${h.fc || '#000000'}"></label>
        <label>Value color<input type="color" class="hd-vc ${HI} h-8 p-0" value="${h.vc || '#000000'}"></label>
        <label>Size (px)<input type="number" min="8" max="40" class="hd-s ${HI}" value="${h.s || def[i]}"></label>
        <label>Align<select class="hd-a ${HI}">${['left', 'center', 'right'].map(a => `<option value="${a}" ${(h.a || 'center') === a ? 'selected' : ''}>${a}</option>`).join('')}</select></label>
      </div></div>`;
  }).join(''));
}

/** ডেস্ক্রিপশন: হেডিং সারিগুলোর মান পড়ে (ফন্ট সাইজ ৮–৪০ এর মধ্যে বাঁধা) এবং ব্রাউজারে সেভ করে। */
function readHead() {
  const rows = $('.hd-row').map((_, r) => { const g = c => $(r).find(c);
    return { f: g('.hd-f').val().trim(), v: g('.hd-v').val().trim(), fc: g('.hd-fc').val(), vc: g('.hd-vc').val(),
      s: Math.min(40, Math.max(8, +g('.hd-s').val() || 14)), a: AL[g('.hd-a').val()] ? g('.hd-a').val() : 'center' }; }).get();
  try { localStorage.setItem('pdfHead', JSON.stringify(rows)); } catch (e) { }
  return rows;
}

/** ডেস্ক্রিপশন: হেডিংয়ের HTML — রং ও সাইজ টেইলউইন্ড arbitrary ক্লাসে (text-[#hex], text-[18px]); কাস্টম CSS নয়। */
const headHtml = hs => hs.filter(h => h.f || h.v).map(h =>
  `<div class="${AL[h.a]} mb-1"><span class="font-bold text-[${h.fc}] text-[${h.s}px]">${esc(h.f)}${h.f && h.v ? ':' : ''}</span> <span class="text-[${h.vc}] text-[${h.s}px]">${esc(h.v)}</span></div>`).join('');

/** ডেস্ক্রিপশন: PDF ডাউনলোড (html2canvas + jsPDF)।
 *  - কলাম ৬ বা কম হলে A4 পোর্ট্রেট, ৬ এর বেশি হলে ল্যান্ডস্কেপ (ক্রম কলাম গণনায় ধরা হয় না)।
 *  - বামে "ক্রম/SL" কলাম; বাংলায় ক্রমিক নম্বর বাংলা অঙ্কে।
 *  - উপরে সর্বোচ্চ ৪টি কাস্টম হেডিং (শুধু প্রথম পেজে)।
 *  - পেজ ভাগ হয় রো-এর সীমানায়; প্রতি পেজে শুধু টেবিল হেডার রিপিট হয়।
 *  - ঘরের লেখা লাইন থেকে দূরে রাখতে CELL এর padding বদলানো যায় (pt/pb)। */
const CELL = 'px-2 pt-1 pb-3 leading-snug'; // ঘরের padding: লেখা নিচের লাইনে লেগে গেলে pb বাড়ান, উপরে লেগে গেলে pt বাড়ান
$('#dl-pdf').on('click', async () => {
  const d = dlData(); if (!d) return;
  const L = dlLang(), land = d.head.length > 6, hs = readHead();
  Sw.fire({ title: 'PDF তৈরি হচ্ছে...', allowOutsideClick: false, showConfirmButton: false, didOpen: () => Swal.showLoading() });
  const sl = i => L === 'bn' ? en2bn(i + 1) : String(i + 1);
  const th = h => `<th class="border border-black ${CELL} bg-neutral-200 text-left align-middle">${esc(h)}</th>`;
  const el = $(`<div class="absolute left-0 top-0 -z-50 ${land ? 'w-[1060px]' : 'w-[720px]'} bg-white text-black p-2 font-sans">
    <div class="mb-3">${headHtml(hs)}</div>
    <table class="w-full text-xs border-collapse"><thead><tr>${th(L === 'bn' ? 'ক্রম' : 'SL')}${d.head.map(th).join('')}</tr></thead>
    <tbody>${d.body.map((r, i) => '<tr>' + `<td class="border border-black ${CELL} align-middle">${sl(i)}</td>` + r.map(c => `<td class="border border-black ${CELL} align-middle break-words">${esc(c)}</td>`).join('') + '</tr>').join('')}</tbody></table></div>`).appendTo('body')[0];
  try {
    await document.fonts.ready;
    await new Promise(res => setTimeout(res, 400)); // টেইলউইন্ড CDN ক্লাস তৈরির সময়
    const sc = Math.min(2, Math.max(1, 14000 / el.offsetHeight));
    const c = await html2canvas(el, { scale: sc, backgroundColor: '#ffffff', scrollX: 0, scrollY: -window.scrollY });
    const pdf = new window.jspdf.jsPDF({ orientation: land ? 'landscape' : 'portrait', unit: 'mm', format: 'a4' });
    const m = 8, cw = (land ? 297 : 210) - 2 * m, chm = (land ? 210 : 297) - 2 * m;
    const k = c.width / cw, maxH = chm * k, top = el.getBoundingClientRect().top;
    const tr = el.querySelector('thead').getBoundingClientRect();
    const ht = (tr.top - top) * sc, hb = tr.height * sc;                                                        // টেবিল হেডারের শুরু ও উচ্চতা (px)
    const bots = [...el.querySelectorAll('tbody tr')].map(t => (t.getBoundingClientRect().bottom - top) * sc); // প্রতি রো-এর নিচের সীমা
    let start = 0, pg = 0;
    while (start < c.height - 1) {
      const limit = start + (pg ? maxH - hb : maxH);
      const end = c.height <= limit ? c.height : (bots.filter(b => b > start + 1 && b <= limit).pop() || limit);
      const pc = document.createElement('canvas'), x = pc.getContext('2d');
      pc.width = c.width; pc.height = Math.ceil((pg ? hb : 0) + (end - start));
      x.fillStyle = '#fff'; x.fillRect(0, 0, pc.width, pc.height);
      if (pg) x.drawImage(c, 0, ht, c.width, hb, 0, 0, c.width, hb);                                // পরের পেজে শুধু টেবিল হেডার রিপিট
      x.drawImage(c, 0, start, c.width, end - start, 0, pg ? hb : 0, c.width, end - start);
      if (pg) pdf.addPage();
      pdf.addImage(pc.toDataURL('image/jpeg', 0.92), 'JPEG', m, m, cw, pc.height / k);
      start = end; pg++;
    }
    pdf.save('contacts-' + L + '.pdf');
    Swal.close(); Sw.fire('সফল', 'PDF ডাউনলোড শুরু হয়েছে', 'success');
  } catch (err) {
    console.error(err); Swal.close(); Sw.fire('ত্রুটি', 'PDF তৈরি করা যায়নি: ' + (err.message || err), 'error');
  } finally { el.remove(); }
});

/* ---------- শুরু ---------- */

/** ডেস্ক্রিপশন: পেজ লোডে সেভ করা সেশন থাকলে অটো লগিন, নইলে লগিন মডাল। */
/** ডেস্ক্রিপশন: সব পাসওয়ার্ড ঘরে Show/Hide বাটন যোগ করে (ঘর র‍্যাপারে মুড়ে ডানদিকে বাটন বসায়)। */
function initPassToggle() {
  $('input[type=password]').each(function () {
    const inp = $(this).addClass('pr-14').wrap('<div class="relative"></div>');
    $('<button type="button" class="absolute right-2 top-1/2 -translate-y-1/2 text-xs underline text-cyan-800">Show</button>')
      .insertAfter(inp).on('click', function () {
        const show = inp.attr('type') === 'password';
        inp.attr('type', show ? 'text' : 'password'); $(this).text(show ? 'Hide' : 'Show');
      });
  });
}

(async function init() {
  initHead(); initPassToggle(); render();
  const s = sessionStorage.getItem('auth');
  if (s) {
    S.auth = JSON.parse(s);
    const r = await call('login');
    if (r) { S.me = r.user; return loadAll(); }
    S.auth = null; sessionStorage.removeItem('auth');
  }
  openM('#m-login');
})();

/** ডেস্ক্রিপশন: PWA সার্ভিস ওয়ার্কার রেজিস্টার (HTTPS বা localhost এ কাজ করে); ব্যর্থ হলে অ্যাপ স্বাভাবিক চলে। */
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { });