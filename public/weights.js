'use strict';
// Weight calculator: stocked sizes and weights (kg per metre, or kg per sheet).
// Shared by the candidate portal and the recruiter dashboard.

const WEIGHT_DATA = {
  'Aluminium': {
    'Round bar': { unit: 'kg/m', data: [['1/8"', 0.021], ['3/16"', 0.051], ['1/4"', 0.089], ['5/16"', 0.138], ['3/8"', 0.199], ['7/16"', 0.271], ['1/2"', 0.354], ['9/16"', 0.448], ['5/8"', 0.554], ['3/4"', 0.796], ['7/8"', 1.083], ['1"', 1.414], ['1 1/8"', 1.786], ['1 1/4"', 2.202], ['1 3/8"', 2.679], ['1 1/2"', 3.185], ['1 3/4"', 4.345], ['2"', 5.655], ['2 1/2"', 8.855], ['3"', 12.37], ['4"', 22.02], ['5"', 34.4], ['6"', 49.4]] },
    'Square bar': { unit: 'kg/m', data: [['1/4"', 0.11], ['3/8"', 0.24], ['1/2"', 0.44], ['5/8"', 0.69], ['3/4"', 0.988], ['1"', 1.76], ['1 1/4"', 2.74], ['1 1/2"', 3.96], ['2"', 7.024], ['3"', 15.805], ['4"', 28.127]] },
    'Flat bar': { unit: 'kg/m', data: [['1/2" x 1/8"', 0.11], ['1/2" x 1/4"', 0.22], ['3/4" x 1/8"', 0.165], ['3/4" x 1/4"', 0.33], ['1" x 1/8"', 0.22], ['1" x 1/4"', 0.44], ['1" x 1/2"', 0.88], ['1 1/4" x 1/4"', 0.55], ['1 1/2" x 1/4"', 0.66], ['2" x 1/4"', 0.88], ['2" x 1/2"', 1.76], ['3" x 1/4"', 1.32], ['4" x 1/4"', 1.76]] },
    'Sheet (2m × 1m)': { unit: 'kg/sheet', data: [['0.5mm', 2.7], ['0.7mm', 3.8], ['0.9mm', 4.9], ['1.2mm', 6.5], ['1.5mm', 8.1], ['2mm', 11], ['3mm', 16.3], ['4mm', 21.7], ['5mm', 27.2], ['6mm', 32.6]] }
  },
  'Stainless Steel': {
    'Round bar': { unit: 'kg/m', data: [['3mm', 0.055], ['5mm', 0.154], ['6mm', 0.222], ['8mm', 0.395], ['10mm', 0.617], ['12mm', 0.888], ['15mm', 1.39], ['20mm', 2.47], ['25mm', 3.85], ['30mm', 5.55], ['40mm', 9.86], ['50mm', 15.41], ['1/4"', 0.248], ['3/8"', 0.559], ['1/2"', 0.994], ['3/4"', 2.24], ['1"', 3.98], ['1 1/2"', 8.94], ['2"', 15.9], ['3"', 38], ['4"', 66]] },
    'Square bar': { unit: 'kg/m', data: [['10mm', 0.785], ['12mm', 1.13], ['15mm', 1.77], ['20mm', 3.14], ['25mm', 4.91], ['30mm', 7.06], ['40mm', 12.6], ['50mm', 19.6], ['1/4"', 0.33], ['1/2"', 1.3], ['1"', 5], ['2"', 20]] },
    'Flat bar': { unit: 'kg/m', data: [['12 x 3mm', 0.285], ['20 x 3mm', 0.474], ['25 x 3mm', 0.593], ['50 x 3mm', 1.19], ['25 x 5mm', 0.981], ['50 x 5mm', 1.97], ['25 x 6mm', 1.18], ['50 x 6mm', 2.36], ['100 x 6mm', 4.71], ['25 x 10mm', 1.97], ['50 x 10mm', 3.93], ['100 x 10mm', 7.85]] },
    'Sheet': { unit: 'kg/sheet', data: [['0.5mm', 8], ['0.7mm', 11.2], ['0.9mm', 14.4], ['1.2mm', 19.2], ['1.5mm', 24], ['2mm', 32], ['3mm', 48], ['4mm', 64], ['5mm', 80], ['6mm', 96]] }
  },
  'Copper': {
    'Round bar': { unit: 'kg/m', data: [['1/8"', 0.07], ['3/16"', 0.159], ['5mm', 0.175], ['6mm', 0.253], ['1/4"', 0.282], ['8mm', 0.45], ['3/8"', 0.637], ['10mm', 0.703], ['12mm', 1.01], ['1/2"', 1.13], ['15mm', 1.58], ['5/8"', 1.76], ['3/4"', 2.55], ['20mm', 2.82], ['25mm', 4.39], ['1"', 4.54], ['30mm', 6.33], ['2"', 18], ['3"', 40.6]] },
    'Square bar': { unit: 'kg/m', data: [['3/8"', 0.82], ['1/2"', 1.48], ['5/8"', 2.28], ['3/4"', 3.31], ['1"', 5.7], ['1 1/2"', 12.88], ['2"', 22.8]] },
    'Flat bar': { unit: 'kg/m', data: [['1/2" x 1/8"', 0.36], ['3/4" x 1/8"', 0.54], ['1" x 1/8"', 0.72], ['1" x 1/4"', 1.43], ['2" x 1/4"', 2.87], ['2" x 1/2"', 5.74]] },
    'Sheet': { unit: 'kg/sheet', data: [['0.9mm', 16], ['1.2mm', 21.4], ['1.5mm', 26.7], ['2mm', 35.6], ['3mm', 53.4], ['4mm', 71.22], ['5mm', 89.03], ['6mm', 106.8]] }
  },
  'Brass': {
    'Round bar': { unit: 'kg/m', data: [['1/8"', 0.066], ['3/16"', 0.151], ['5mm', 0.166], ['6mm', 0.239], ['1/4"', 0.267], ['8mm', 0.426], ['3/8"', 0.603], ['10mm', 0.666], ['12mm', 0.959], ['1/2"', 1.073], ['15mm', 1.5], ['5/8"', 1.63], ['3/4"', 2.42], ['20mm', 2.67], ['25mm', 4.16], ['1"', 4.3], ['30mm', 5.99], ['2"', 17.17], ['3"', 38.62]] },
    'Square bar': { unit: 'kg/m', data: [['1/4"', 0.34], ['3/8"', 0.77], ['1/2"', 1.37], ['3/4"', 3.08], ['1"', 5.48], ['1 1/2"', 12.3], ['2"', 21.9]] },
    'Flat bar': { unit: 'kg/m', data: [['1/2" x 1/8"', 0.34], ['3/4" x 1/8"', 0.51], ['1" x 1/8"', 0.69], ['1" x 1/4"', 1.37], ['2" x 1/4"', 2.7], ['2" x 1/2"', 5.4]] },
    'Sheet': { unit: 'kg/sheet', data: [['0.5mm', 9.3], ['0.7mm', 11.8], ['0.9mm', 15.2], ['1.2mm', 20.3], ['1.5mm', 25.3], ['2mm', 33.8], ['3mm', 50.7], ['4mm', 68.6], ['6mm', 102.9]] }
  },
  'Phosphor Bronze': {
    'Round bar': { unit: 'kg/m', data: [['1/2"', 1.31], ['5/8"', 1.97], ['3/4"', 2.95], ['7/8"', 3.94], ['1"', 4.92], ['1 1/4"', 7.55], ['1 1/2"', 10.83], ['2"', 19.03], ['2 1/2"', 29.2], ['3"', 42.32], ['4"', 75.79], ['5"', 118.11], ['6"', 169.29]] }
  }
};

// Renders the calculator into `el`. compact: true for the narrow sidebar card.
function renderWeightCalculator(el, { compact = false } = {}) {
  const e = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const opts = list => list.map(v => `<option>${e(v)}</option>`).join('');
  const mats = Object.keys(WEIGHT_DATA);
  el.innerHTML = `
    <div class="calc ${compact ? 'compact' : ''}">
      <div class="calc-grid">
        <div class="field"><label>Material</label><select data-c="mat">${opts(mats)}</select></div>
        <div class="field"><label>Form</label><select data-c="form"></select></div>
        <div class="field"><label>Size</label><select data-c="size"></select></div>
        <div class="field"><label data-c="qty-label">Length (metres)</label><input data-c="qty" type="number" min="0" step="0.1" value="1" inputmode="decimal"/></div>
      </div>
      <div class="calc-out" data-c="out" aria-live="polite"></div>
    </div>`;
  const $c = k => el.querySelector(`[data-c="${k}"]`);
  const fillForms = () => { $c('form').innerHTML = opts(Object.keys(WEIGHT_DATA[$c('mat').value])); fillSizes(); };
  const fillSizes = () => {
    const fd = WEIGHT_DATA[$c('mat').value][$c('form').value];
    $c('size').innerHTML = fd.data.map(([s], i) => `<option value="${i}">${e(s)}</option>`).join('');
    $c('qty-label').textContent = fd.unit === 'kg/sheet' ? 'Number of sheets' : 'Length (metres)';
    $c('qty').step = fd.unit === 'kg/sheet' ? '1' : '0.1';
    calc();
  };
  const calc = () => {
    const fd = WEIGHT_DATA[$c('mat').value][$c('form').value];
    const [size, w] = fd.data[Number($c('size').value) || 0];
    const qty = Math.max(0, Number($c('qty').value) || 0);
    const perSheet = fd.unit === 'kg/sheet';
    $c('out').innerHTML = `
      <div class="calc-row"><span>${e($c('mat').value)} ${e($c('form').value.toLowerCase())} · ${e(size)}</span><b>${w.toFixed(3)} <small>${fd.unit}</small></b></div>
      <div class="calc-row total"><span>Total for ${qty} ${perSheet ? (qty === 1 ? 'sheet' : 'sheets') : 'm'}</span><b>${(w * qty).toFixed(2)} <small>kg</small></b></div>`;
  };
  $c('mat').onchange = fillForms;
  $c('form').onchange = fillSizes;
  $c('size').onchange = calc;
  $c('qty').oninput = calc;
  fillForms();
}
