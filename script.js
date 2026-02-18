// Configuration
const SAMPLE_RATE = 128; // Hz
const WINDOW_SIZE = 256; // samples (2 seconds)
const UPDATE_INTERVAL = 100; // ms

// Frequency Bands
const BANDS = {
    delta: { min: 0.5, max: 4, color: '#3498db' },
    theta: { min: 4, max: 8, color: '#9b59b6' },
    alpha: { min: 8, max: 13, color: '#2ecc71' },
    beta: { min: 13, max: 30, color: '#e67e22' }
};

// State
let isSeizureMode = false;
let time = 0;
let signalBuffer = new Array(WINDOW_SIZE).fill(0);

// Chart Instances
let waveformChart;
let spectrumChart;

// DOM Elements
const btnNormal = document.getElementById('btn-normal');
const btnSeizure = document.getElementById('btn-seizure');
const statusEl = document.getElementById('detection-status');
const detailsEl = document.getElementById('detection-details');
const energyEls = {
    delta: document.getElementById('energy-delta'),
    theta: document.getElementById('energy-theta'),
    alpha: document.getElementById('energy-alpha'),
    beta: document.getElementById('energy-beta')
};

// Event Listeners
btnNormal.addEventListener('click', () => {
    isSeizureMode = false;
    btnNormal.classList.add('active');
    btnSeizure.classList.remove('active');
});

btnSeizure.addEventListener('click', () => {
    isSeizureMode = true;
    btnSeizure.classList.add('active');
    btnNormal.classList.remove('active');
});

// Initialization
function init() {
    initCharts();
    setInterval(updateLoop, UPDATE_INTERVAL);
}

function initCharts() {
    // Waveform Chart
    const ctxWave = document.getElementById('waveformChart').getContext('2d');
    waveformChart = new Chart(ctxWave, {
        type: 'line',
        data: {
            labels: Array.from({ length: WINDOW_SIZE }, (_, i) => i),
            datasets: [{
                label: 'Amplitude (µV)',
                data: signalBuffer,
                borderColor: '#2c3e50',
                borderWidth: 1,
                pointRadius: 0,
                tension: 0.4
            }]
        },
        options: {
            responsive: true,
            animation: false,
            scales: {
                x: { display: false },
                y: { min: -50, max: 50 }
            },
            plugins: { legend: { display: false } }
        }
    });

    // Spectrum Chart
    const ctxSpec = document.getElementById('spectrumChart').getContext('2d');
    spectrumChart = new Chart(ctxSpec, {
        type: 'bar',
        data: {
            labels: Object.keys(BANDS),
            datasets: [{
                label: 'Energy',
                data: [0, 0, 0, 0],
                backgroundColor: Object.values(BANDS).map(b => b.color)
            }]
        },
        options: {
            responsive: true,
            animation: { duration: 100 },
            scales: {
                y: { beginAtZero: true, max: 1000 } // Adjust max based on energy levels
            }
        }
    });
}

// Signal Generation
function generateNextSample() {
    time += 1 / SAMPLE_RATE;
    let sample = 0;
    
    // Base noise (present in both)
    sample += (Math.random() - 0.5) * 5; 

    if (isSeizureMode) {
        // Seizure: High amplitude rhythmic activity (3-5 Hz, Theta/Delta border)
        // Main seizure driver: ~4Hz high amplitude
        sample += Math.sin(2 * Math.PI * 4 * time) * 30;
        // Harmonics
        sample += Math.sin(2 * Math.PI * 8 * time) * 5;
    } else {
        // Normal: Alpha (8-13 Hz) and Beta (13-30 Hz) background activity
        // Alpha waves (relaxed state)
        sample += Math.sin(2 * Math.PI * 10 * time) * 5;
        // Beta waves (active thought)
        sample += Math.sin(2 * Math.PI * 20 * time) * 2;
        // Some artifacts
        sample += Math.sin(2 * Math.PI * 0.5 * time) * 2;
    }

    return sample;
}

// FFT Implementation (Cooley-Tukey)
function fft(signal) {
    const n = signal.length;
    if (n <= 1) return signal.map(x => ({ re: x, im: 0 }));

    const even = fft(signal.filter((_, i) => i % 2 === 0));
    const odd = fft(signal.filter((_, i) => i % 2 !== 0));

    const result = new Array(n);
    for (let k = 0; k < n / 2; k++) {
        const angle = -2 * Math.PI * k / n;
        const w = { re: Math.cos(angle), im: Math.sin(angle) };
        const oddK = {
            re: w.re * odd[k].re - w.im * odd[k].im,
            im: w.re * odd[k].im + w.im * odd[k].re
        };

        result[k] = {
            re: even[k].re + oddK.re,
            im: even[k].im + oddK.im
        };
        result[k + n / 2] = {
            re: even[k].re - oddK.re,
            im: even[k].im - oddK.im
        };
    }
    return result;
}

// Main Loop
function updateLoop() {
    // 1. Shift buffer and add new samples
    // Add multiple samples per frame to simulate real-time speed
    const samplesPerFrame = Math.floor(SAMPLE_RATE * (UPDATE_INTERVAL / 1000));
    
    for (let i = 0; i < samplesPerFrame; i++) {
        signalBuffer.shift();
        signalBuffer.push(generateNextSample());
    }

    // 2. Compute FFT
    const spectrum = fft(signalBuffer);
    
    // 3. Compute Energy in Bands
    // Magnitude = sqrt(re^2 + im^2)
    // Freq resolution = SAMPLE_RATE / WINDOW_SIZE = 128 / 256 = 0.5 Hz per bin
    const binWidth = SAMPLE_RATE / WINDOW_SIZE;
    
    const energies = { delta: 0, theta: 0, alpha: 0, beta: 0 };
    
    // We only need first half of spectrum (Nyquist)
    for (let i = 0; i < spectrum.length / 2; i++) {
        const freq = i * binWidth;
        const magnitude = Math.sqrt(spectrum[i].re ** 2 + spectrum[i].im ** 2);
        
        // Normalize magnitude
        const energy = magnitude / WINDOW_SIZE;

        if (freq >= BANDS.delta.min && freq <= BANDS.delta.max) energies.delta += energy;
        if (freq >= BANDS.theta.min && freq <= BANDS.theta.max) energies.theta += energy;
        if (freq >= BANDS.alpha.min && freq <= BANDS.alpha.max) energies.alpha += energy;
        if (freq >= BANDS.beta.min && freq <= BANDS.beta.max) energies.beta += energy;
    }

    // 4. Update UI
    updateCharts(energies);
    detectSeizure(energies);
}

function updateCharts(energies) {
    // Update Waveform
    waveformChart.data.datasets[0].data = signalBuffer;
    waveformChart.update('none'); // 'none' for performance

    // Update Spectrum
    spectrumChart.data.datasets[0].data = [
        energies.delta,
        energies.theta,
        energies.alpha,
        energies.beta
    ];
    spectrumChart.update('none');

    // Update Text
    energyEls.delta.textContent = energies.delta.toFixed(2);
    energyEls.theta.textContent = energies.theta.toFixed(2);
    energyEls.alpha.textContent = energies.alpha.toFixed(2);
    energyEls.beta.textContent = energies.beta.toFixed(2);
}

function detectSeizure(energies) {
    // Detection Logic: High energy in 3-5Hz band (falling in Delta/Theta)
    // For simplicity, we check if Theta or Delta is significantly dominant
    const totalEnergy = energies.delta + energies.theta + energies.alpha + energies.beta;
    
    // Thresholds
    const seizureThreshold = 10; // Experimental value based on simulation amplitude
    
    // Check for specific 3-5Hz activity (which splits across Delta and Theta)
    // In our simulation, seizure is 4Hz (Theta start)
    
    let isDetected = false;
    let message = "Normal frequency distribution detected.";
    
    // Seizure condition: High Theta/Delta compared to Alpha/Beta
    if (energies.theta > seizureThreshold || energies.delta > seizureThreshold) {
         isDetected = true;
         message = `High energy in 3–5 Hz band detected (${energies.theta.toFixed(1)} / ${energies.delta.toFixed(1)}) → seizure-like activity.`;
    }

    if (isDetected) {
        statusEl.textContent = "⚠️ SEIZURE DETECTED";
        statusEl.className = "status-seizure";
        detailsEl.textContent = message;
    } else {
        statusEl.textContent = "Normal Activity";
        statusEl.className = "status-normal";
        detailsEl.textContent = message;
    }
}

// Start
init();
