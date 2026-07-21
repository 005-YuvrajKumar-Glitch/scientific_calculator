// --- Global Computational State Architecture ---
let currentActiveMode = 'sci';
let isDegreeMode = true;
let isShiftActive = false;
let memoryValue = 0;
let currentBase = 10;

// Dashboard Memory Registers Map (Cloud/Local Store Sandbox Sync)
let registers = { A: 0, B: 0, X: 0, Y: 0 };

const display = document.getElementById("display");
const historyDisplay = document.getElementById("history-display");
const latexPreview = document.getElementById("latex-preview");

// Initialize application state registers from local memory sandbox configurations
window.addEventListener('DOMContentLoaded', () => {
    Object.keys(registers).forEach(v => {
        const stored = localStorage.getItem(`reg_var_${v}`);
        if(stored) {
            registers[v] = parseFloat(stored);
            document.getElementById(`reg-var-${v}`).value = stored;
        }
    });
});

function switchMode(targetMode) {
    currentActiveMode = targetMode;
    document.querySelectorAll('.mode-tab').forEach((tab, index) => {
        const modes = ['sci', 'base-n', 'graph', 'vector', 'cas-calc', 'convert', 'matrix', 'solver', 'finance'];
        tab.classList.toggle('active', modes[index] === targetMode);
    });

    document.querySelectorAll('.mode-panel').forEach(panel => panel.classList.add('hidden'));
    document.getElementById(`panel-${targetMode}`).classList.remove('hidden');

    document.getElementById("deg-rad-toggle").classList.toggle('hidden-mode', targetMode !== 'sci');
    document.getElementById("base-mode-indicator").classList.toggle('hidden-mode', targetMode !== 'base-n');
    clearDisplay();
    
    updateLatexPreview();
    if (targetMode === 'convert') updateConverterUnits();
    if (targetMode === 'matrix') buildMatrixInputs();
    if (targetMode === 'graph') {
        toggleGraphType(); // To set initial input visibility
        plotGraph();
    }
}

function toLatex(expr) {
    if (!expr) return "";
    return expr.replace(/ /g, '')
        .replace(/×/g, '\\times ')
        .replace(/÷/g, '\\div ')
        .replace(/sqrt\((.*?)\)/g, '\\sqrt{$1}')
        .replace(/log\((.*?)\)/g, '\\log_{10}($1)')
        .replace(/ln\((.*?)\)/g, '\\ln($1)')
        .replace(/\^/g, '^')
        .replace(/π/g, '\\pi ')
        .replace(/<=/g, '\\le ')
        .replace(/>=/g, '\\ge ');
}

function updateLatexPreview() {
    if (currentActiveMode !== 'sci' || !window.MathJax) { latexPreview.innerHTML = ''; return; }
    const expr = display.value;
    latexPreview.innerHTML = `$$${toLatex(expr)}$$`;
    MathJax.typesetPromise([latexPreview]).catch(err => console.error("MathJax Error:", err));
}

// --- Scientific Core Evaluator Engines ---
function appendValue(val) { if (display.value === "Error") clearDisplay(); display.value += val; updateLatexPreview(); }
function clearDisplay() { display.value = ""; historyDisplay.innerText = ""; updateLatexPreview(); }
function deleteLast() { display.value = display.value.slice(0, -1); updateLatexPreview(); }
function appendPi() { appendValue("π"); }
function toggleAngleMode() { isDegreeMode = !isDegreeMode; document.getElementById("deg-rad-toggle").innerText = isDegreeMode ? "DEG" : "RAD"; }
function toggleShift() {
    isShiftActive = !isShiftActive;
    document.getElementById("shift-btn").classList.toggle("active", isShiftActive);
    document.querySelectorAll(".primary-fn").forEach(el => el.classList.toggle("hidden", isShiftActive));
    document.querySelectorAll(".shift-fn").forEach(el => el.classList.toggle("hidden", !isShiftActive));
}

function evaluateExpression(expr) {
    let sanitized = expr.replace(/π/g, `(${Math.PI})`).replace(/e/g, `(${Math.E})`).replace(/÷/g, "/").replace(/×/g, "*");
    if (sanitized.includes('^')) {
        let parts = sanitized.split('^');
        if(parts.length === 2 && parts[0] !== "" && parts[1] !== "") sanitized = `Math.pow(${parts[0]}, ${parts[1]})`;
    }
    try {
        if (!sanitized.trim()) return 0;
        // Inject runtime variables register values straight into evaluator core maps
        let context = { ...registers };
        const res = math.evaluate(sanitized, context);
        return isNaN(res) || !isFinite(res) ? "Error" : res;
    } catch { return "Error"; }
}

function calculate() {
    let currentInput = display.value.trim();
    if (!currentInput || currentInput === "Error") return;
    let result = evaluateExpression(currentInput);
    if (result !== "Error") {
        result = Number(result.toFixed(11));
        historyDisplay.innerText = currentInput + " =";
        pushHistory(currentInput, result);
        display.value = result; 
    } else { 
        display.value = "Error"; 
    }
    updateLatexPreview();
}

function explainExpression() {
    const expr = display.value.replace(/÷/g, "/").replace(/×/g, "*");
    const output = document.getElementById("explanation-content");
    let steps = [];
    try {
        let node = math.parse(expr);
        steps.push(`<strong>Initial Expression:</strong> <code>${node.toString()}</code>`);
        steps.push("<strong>Applying PEMDAS/BODMAS rule:</strong>");

        let stepCount = 1;
        function solveAndExplain(n) {
            if (n.isParenthesisNode) {
                const subResult = solveAndExplain(n.content);
                const subExpr = n.content.toString();
                steps.push(`<strong>Step ${stepCount++}:</strong> Evaluate parenthesis <code>(${subExpr})</code> = ${subResult}`);
                return subResult;
            }
            if (n.isOperatorNode) {
                const args = n.args.map(arg => solveAndExplain(arg));
                const subExpr = n.toString();
                const result = math.evaluate(n.toString(), { ...registers });
                steps.push(`<strong>Step ${stepCount++}:</strong> Calculate <code>${subExpr}</code> = ${result}`);
                return result;
            }
            if (n.isSymbolNode) {
                return registers[n.name] || 0;
            }
            if (n.isConstantNode) {
                return n.value;
            }
        }
        
        // This is a simplified recursive descent explainer. It shows operations but may not perfectly match strict left-to-right evaluation for same-precedence operators.
        math.parse(expr).traverse({
            filter: (node) => node.isOperatorNode,
            enter: (node) => {
                steps.push(`<strong>Step ${stepCount++}:</strong> Evaluate <code>${node.toString()}</code> = ${math.format(node.evaluate(), {precision: 10})}`);
            }
        });

        const finalResult = evaluateExpression(expr);
        steps.push(`<strong>Final Result:</strong> ${finalResult}`);
        output.innerHTML = steps.join("<br>");
    } catch (e) {
        output.innerHTML = "Could not generate explanation. <br>" + e.message;
    }
}

function handleTrig(type) {
    let val = evaluateExpression(display.value || "0"); if(val === "Error") return;
    display.value = !isShiftActive ? `(${type}(${val}${isDegreeMode ? ' deg' : ''}))` : `(a${type}(${val})${isDegreeMode ? ' to deg' : ''})`;
    calculate();
}
function handleLog(type) {
    let val = evaluateExpression(display.value || "0"); if(val === "Error" || val <= 0) return display.value = "Error";
    display.value = !isShiftActive ? `${type}(${val})` : type === 'ln' ? `exp(${val})` : `10^(${val})`;
    calculate(); if(isShiftActive) toggleShift();
}
function handlePower() {
    let val = evaluateExpression(display.value || "0"); if(val === "Error") return;
    display.value = !isShiftActive ? Math.pow(val, 2) : Math.pow(val, 3); if(isShiftActive) toggleShift();
}
function handleRoot() {
    let val = evaluateExpression(display.value || "0"); if(val === "Error" || val < 0) return display.value = "Error";
    display.value = `sqrt(${val})`;
    calculate();
}

// --- MODE 3: Plotly Cartesian 2D & 3D Spatial Graphing Engines ---
function toggleGraphType() {
    const mode = document.getElementById("graph-dimension").value;
    ['2d', 'parametric', 'polar', '3d'].forEach(m => {
        document.getElementById(`graph-inputs-${m}`).classList.toggle('hidden', m !== mode);
    });
    plotGraph();
}

function addFunctionInput() {
    const container = document.getElementById('function-inputs-container');
    const newRow = document.createElement('div');
    newRow.className = 'function-input-row';
    newRow.innerHTML = `
        <input type="text" class="graph-expr-input" placeholder="e.g., cos(x)">
        <button class="remove-btn" onclick="removeFunctionInput(this)">×</button>
    `;
    container.appendChild(newRow);
}

function removeFunctionInput(button) {
    button.parentElement.remove();
    plotGraph();
}

function plotGraph() {
    const mode = document.getElementById("graph-dimension").value;
    const traces = [];
    let layout = {
        paper_bgcolor: 'rgba(0,0,0,0)', plot_bgcolor: 'rgba(0,0,0,0)',
        margin: { t: 20, b: 40, l: 40, r: 20 },
        xaxis: { gridcolor: 'rgba(255,255,255,0.1)', zerolinecolor: 'rgba(255,255,255,0.4)', tickfont: { color: '#9ca3af' } },
        yaxis: { gridcolor: 'rgba(255,255,255,0.1)', zerolinecolor: 'rgba(255,255,255,0.4)', tickfont: { color: '#9ca3af' } }
    };

    try {
        if (mode === '2d') {
            const exprInputs = document.querySelectorAll('.graph-expr-input');
            const xValues = math.range(-10, 10, 0.1).toArray();
            exprInputs.forEach((input, index) => {
                if (!input.value) return;
                const compiled = math.compile(input.value);
                const yValues = xValues.map(x => {
                    try { return compiled.evaluate({ x: x }); } catch { return null; }
                });
                traces.push({ x: xValues, y: yValues, type: 'scatter', mode: 'lines', name: `f${index+1}(x)` });
            });
        } else if (mode === 'parametric') {
            const exprXt = document.getElementById('graph-expr-xt').value;
            const exprYt = document.getElementById('graph-expr-yt').value;
            if (exprXt && exprYt) {
                const compiledX = math.compile(exprXt);
                const compiledY = math.compile(exprYt);
                const tValues = math.range(0, 2 * Math.PI, 0.05).toArray();
                const xValues = tValues.map(t => { try { return compiledX.evaluate({ t: t }); } catch { return null; } });
                const yValues = tValues.map(t => { try { return compiledY.evaluate({ t: t }); } catch { return null; } });
                traces.push({ x: xValues, y: yValues, type: 'scatter', mode: 'lines' });
            }
        } else if (mode === 'polar') {
            const exprR = document.getElementById('graph-expr-polar').value;
            if (exprR) {
                const compiledR = math.compile(exprR);
                const tValues = math.range(0, 2 * Math.PI, 0.01).toArray();
                const rValues = tValues.map(t => { try { return compiledR.evaluate({ t: t }); } catch { return null; } });
                const xValues = rValues.map((r, i) => r * Math.cos(tValues[i]));
                const yValues = rValues.map((r, i) => r * Math.sin(tValues[i]));
                traces.push({ x: xValues, y: yValues, type: 'scatter', mode: 'lines' });
            }
        } else if (mode === '3d') {
            const expr3d = document.getElementById('graph-expr-3d').value;
            if (!expr3d) throw new Error("No 3D expression provided.");
            const compiled = math.compile(expr3d);
            // Generate 3D Meshgrid spatial dimensions maps
            const xRange = math.range(-5, 5, 0.5).toArray();
            const yRange = math.range(-5, 5, 0.5).toArray();
            let zValues = [];
            for (let i = 0; i < xRange.length; i++) {
                let row = [];
                for (let j = 0; j < yRange.length; j++) {
                    try { row.push(compiled.evaluate({ x: xRange[i], y: yRange[j] })); } catch { row.push(0); }
                }
                zValues.push(row);
            }
            traces.push({ x: xRange, y: yRange, z: zValues, type: 'surface', colorscale: 'Viridis' });
            layout = {
                paper_bgcolor: 'rgba(0,0,0,0)', margin: { t: 0, b: 0, l: 0, r: 0 },
                scene: {
                    xaxis: { backgroundcolor: 'rgba(0,0,0,0)', gridcolor: 'rgba(255,255,255,0.1)' },
                    yaxis: { backgroundcolor: 'rgba(0,0,0,0)', gridcolor: 'rgba(255,255,255,0.1)' },
                    zaxis: { backgroundcolor: 'rgba(0,0,0,0)', gridcolor: 'rgba(255,255,255,0.1)' }
                }
            };
        }
        
        if (traces.length > 0) {
            Plotly.newPlot('graphing-viewport-root', traces, layout, { responsive: true });
        } else {
            throw new Error("No valid function to plot.");
        }

    } catch (e) {
        document.getElementById("graphing-viewport-root").innerHTML = `<div class="viewport-placeholder"><p style="color:#ef4444;">Graph Render Fault</p><span>${e.message}</span></div>`;
    }
}

// --- MODE 9: Vector Lab Processor ---
function runVectorOp(op) {
    const out = document.getElementById("vector-output");
    try {
        const vecA = math.matrix(document.getElementById('vector-a').value.split(',').map(Number));
        const vecB = math.matrix(document.getElementById('vector-b').value.split(',').map(Number));
        let result;
        if (op === 'dot') result = `A · B = ${math.dot(vecA, vecB)}`;
        else if (op === 'cross') result = `A × B = ${math.format(math.cross(vecA, vecB))}`;
        else if (op === 'normA') result = `|A| = ${math.norm(vecA).toFixed(4)}`;
        else if (op === 'normB') result = `|B| = ${math.norm(vecB).toFixed(4)}`;
        else if (op === 'angle') {
            const angleRad = math.acos(math.dot(vecA, vecB) / (math.norm(vecA) * math.norm(vecB)));
            result = `Angle θ = ${(angleRad * 180 / Math.PI).toFixed(2)}°`;
        }
        out.innerText = result;
    } catch (e) { out.innerText = "Vector Error: " + e.message; }
}

// --- MODE 4: Math.js Advanced CAS, Calculus & Complex Number Modules ---
function switchSubCAS(sub) {
    ['cas', 'calculus', 'complex'].forEach(s => {
        document.getElementById(`sub-panel-${s}`).classList.toggle('hidden', s !== sub);
        document.getElementById(`sub-tab-${s}`).classList.toggle('active', s === sub);
    });
}
function toggleCalcInputs() {
    const type = document.getElementById("calc-type").value;
    document.getElementById("calc-inputs-row").innerHTML = type === 'derivative' ? 
        `<input type="number" id="calc-at" placeholder="at x value" step="any">` :
        `<input type="number" id="calc-from" placeholder="from limit a"> <input type="number" id="calc-to" placeholder="to limit b">`;
}

function runCASOp(op) {
    const input = document.getElementById("cas-input").value;
    const output = document.getElementById("cas-output");
    try {
        let node = math.parse(input);
        if (op === 'expand') node = math.expand(node);
        if (op === 'simplify') node = math.simplify(node);
        if (op === 'rationalize') node = math.rationalize(node);
        output.innerText = node.toString();
    } catch (e) { output.innerText = "CAS Parsing Error: " + e.message; }
}

function runCalculus() {
    const type = document.getElementById("calc-type").value;
    const expr = document.getElementById("calc-expr").value;
    const output = document.getElementById("cas-output");
    try {
        if (type === 'derivative') {
            const atX = parseFloat(document.getElementById("calc-at").value || 0);
            const d = math.derivative(expr, 'x');
            const slope = d.evaluate({ x: atX }); // Numerical evaluation at point
            output.innerText = `Derivative Eq: d/dx = ${d.toString()}\nInstant Slope at x=${atX}: ${slope}`;
        } else {
            const from = parseFloat(document.getElementById("calc-from").value || 0);
            const to = parseFloat(document.getElementById("calc-to").value || 0);
            
            // Numerical Integration Riemann Trap Rule framework engine execution loop
            const compiled = math.compile(expr);
            let steps = 1000;
            let h = (to - from) / steps;
            let area = 0.5 * (compiled.evaluate({ x: from }) + compiled.evaluate({ x: to }));
            for (let i = 1; i < steps; i++) { area += compiled.evaluate({ x: from + i * h }); }
            output.innerText = `Numerical Integral Area ≈ ${(area * h).toFixed(6)}`;
        }
    } catch (e) { output.innerText = "Calculus Execution Fault: " + e.message; }
}

function runComplexOp(op) {
    const input = document.getElementById("complex-input").value;
    const output = document.getElementById("cas-output");
    try {
        let comp = math.evaluate(input);
        if (op === 'polar') {
            let polar = comp.toPolar();
            output.innerText = `Polar Format r\u2220\u03b8:\n r: ${polar.r.toFixed(4)}, phi: ${(polar.phi * 180 / Math.PI).toFixed(2)}\u00b0`;
        } else if (op === 'rectangular') {
            output.innerText = math.format(comp, { notation: 'fixed', precision: 4 }) + " (Rectangular Mode)";
        } else {
            output.innerText = comp.toString();
        }
    } catch (e) { output.innerText = "Complex Matrix Core Failure: " + e.message; }
}

// --- MODE 7: Combinatorics & Statistical Distribution Suite ---
function switchSubSolver(sub) {
    ['stats', 'prob', 'quad', 'poly', 'linear', 'regression', 'truthtable'].forEach(s => {
        document.getElementById(`sub-panel-${s}`).classList.toggle('hidden', s !== sub);
        document.getElementById(`sub-tab-${s}`).classList.toggle('active', s === sub);
    });
}
function toggleProbInputs() {
    const type = document.getElementById("prob-type").value;
    const isNormal = type === 'normal';
    document.getElementById("prob-n").placeholder = isNormal ? "Mean (\u03bc)" : "n";
    document.getElementById("prob-r").placeholder = isNormal ? "Std Dev (\u03c3)" : "r";
    document.getElementById("prob-x").classList.toggle('hidden', !isNormal);
    document.getElementById("prob-eval-btn").classList.toggle('hidden', !isNormal);
    document.querySelectorAll(".solver-btn-row button").forEach((b, i) => { if(i<2) b.classList.toggle('hidden', isNormal); });
}

function runProbability(op) {
    const n = parseFloat(document.getElementById("prob-n").value || 0);
    const r = parseFloat(document.getElementById("prob-r").value || 0);
    const out = document.getElementById("solver-output");
    try {
        if (op === 'ncr') out.innerText = `Combinations (nCr) = ${math.combinations(n, r)}`;
        else if (op === 'npr') out.innerText = `Permutations (nPr) = ${math.permutations(n, r)}`;
        else {
            const x = parseFloat(document.getElementById("prob-x").value || 0);
            // Error Function (erf) integration for normal distributions
            let z = (x - n) / r;
            let p = 0.5 * (1 + math.erf(z / Math.sqrt(2)));
            out.innerText = `Z-Score = ${z.toFixed(4)}\nCumulative Probability P(X \u2264 x): ${(p * 100).toFixed(4)}%`;
        }
    } catch (e) { out.innerText = "Probability core exception parameter math error."; }
}

function solvePolynomial() {
    const out = document.getElementById("solver-output");
    out.innerHTML = `<strong>Polynomial Root Finder</strong><br>
    This is a placeholder for a feature that requires a dedicated numerical analysis library.<br>
    The open-source <strong>math.js</strong> library does not include a general-purpose polynomial root-finding function for degrees higher than 2.`;
}

function runRegression() {
    const xValsRaw = document.getElementById("regression-x").value;
    const yValsRaw = document.getElementById("regression-y").value;
    const out = document.getElementById("solver-output");

    const x = xValsRaw.split(",").map(n => parseFloat(n.trim())).filter(n => !isNaN(n));
    const y = yValsRaw.split(",").map(n => parseFloat(n.trim())).filter(n => !isNaN(n));

    if (x.length !== y.length || x.length < 2) {
        out.innerText = "Error: X and Y datasets must have at least 2 and the same number of values.";
        return;
    }

    const n = x.length;
    const sumX = math.sum(x);
    const sumY = math.sum(y);
    const sumXY = math.sum(x.map((val, i) => val * y[i]));
    const sumX2 = math.sum(x.map(val => val * val));
    const sumY2 = math.sum(y.map(val => val * val));

    const b = (n * sumXY - sumX * sumY) / (n * sumX2 - sumX * sumX);
    const a = (sumY / n) - b * (sumX / n);

    const r2 = Math.pow((n * sumXY - sumX * sumY) / Math.sqrt((n * sumX2 - sumX * sumX) * (n * sumY2 - sumY * sumY)), 2);

    out.innerText = `Linear Regression:\ny = ${a.toFixed(4)} + ${b.toFixed(4)}x\nCorrelation (R²): ${r2.toFixed(4)}`;

    switchMode('graph');
    const trace1 = { x: x, y: y, mode: 'markers', type: 'scatter', name: 'Data' };
    const xRange = [math.min(x), math.max(x)];
    const yRange = xRange.map(val => a + b * val);
    const trace2 = { x: xRange, y: yRange, mode: 'lines', type: 'scatter', name: 'Best Fit Line' };
    const layout = {
        title: 'Regression Analysis', paper_bgcolor: 'rgba(0,0,0,0)', plot_bgcolor: 'rgba(0,0,0,0)',
        margin: { t: 40, b: 40, l: 40, r: 20 },
        xaxis: { title: 'X Values', gridcolor: 'rgba(255,255,255,0.1)', zerolinecolor: 'rgba(255,255,255,0.4)', tickfont: { color: '#9ca3af' } },
        yaxis: { title: 'Y Values', gridcolor: 'rgba(255,255,255,0.1)', zerolinecolor: 'rgba(255,255,255,0.4)', tickfont: { color: '#9ca3af' } }
    };
    Plotly.newPlot('graphing-viewport-root', [trace1, trace2], layout, { responsive: true });
}

function generateTruthTable() {
    const expr = document.getElementById("truthtable-expr").value;
    const out = document.getElementById("solver-output");
    if (!expr) { out.innerText = "Please enter a boolean expression."; return; }

    const variables = [...new Set(expr.match(/[a-zA-Z]/g))].sort();
    if (variables.length > 8) { out.innerText = "Too many variables (max 8)."; return; }

    // Find sub-expressions for step-by-step evaluation
    let subExprs = new Set();
    expr.replace(/\(([^()]+)\)/g, (_, p1) => subExprs.add(p1.trim()));
    expr.split(/\s+/).forEach((_, i, arr) => {
        if (arr[i+1] && (arr[i+1].toLowerCase() === 'and' || arr[i+1].toLowerCase() === 'or' || arr[i+1].toLowerCase() === 'xor')) {
            subExprs.add(arr.slice(i, i+3).join(' '));
        }
        if (arr[i].toLowerCase() === 'not') subExprs.add(arr.slice(i, i+2).join(' '));
    });
    const allCols = [...variables, ...[...subExprs].sort((a,b) => a.length - b.length), expr];
    const uniqueCols = [...new Set(allCols)];

    let table = '<table class="truth-table"><thead><tr>';
    uniqueCols.forEach(c => table += `<th>${c}</th>`);
    table += '</tr></thead><tbody>';

    for (let i = 0; i < Math.pow(2, variables.length); i++) {
        table += '<tr>';
        let rowValues = {};
        let binary = i.toString(2).padStart(variables.length, '0');
        
        variables.forEach((v, j) => {
            rowValues[v] = parseInt(binary[j]);
        });

        for (const col of uniqueCols) {
            let result;
            if (variables.includes(col)) {
                result = rowValues[col];
            } else {
                try {
                    let evalExpr = col.toLowerCase();
                    for (const v in rowValues) { evalExpr = evalExpr.replace(new RegExp(`\\b${v.toLowerCase()}\\b`, 'g'), rowValues[v]); }
                    evalExpr = evalExpr.replace(/\band\b/g, '&&').replace(/\bor\b/g, '||').replace(/\bnot\b/g, '!').replace(/\bxor\b/g, '^');
                    result = Function(`return ${evalExpr} ? 1 : 0`)();
                } catch { result = '?'; }
            }
            rowValues[col] = result;
            const isFinal = col === expr;
            table += `<td class="${isFinal ? 'final-col' : ''}">${result}</td>`;
        }
        table += '</tr>';
    }
    table += '</tbody></table>';
    out.innerHTML = table;
}

// --- Cloud Simulation/Local storage Sandbox Variable Registers Hooks ---
function saveRegisterVar(v) {
    const val = parseFloat(document.getElementById(`reg-var-${v}`).value || 0);
    registers[v] = val;
    localStorage.setItem(`reg_var_${v}`, val);
}
function injectFormula(formulaStr) {
    if(currentActiveMode === 'sci') { display.value = formulaStr; updateLatexPreview(); }
    else if(currentActiveMode === 'cas-calc') document.getElementById("cas-input").value = formulaStr;
}

function handleFileSelect(event, targetIds) {
    const file = event.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function(e) {
        const text = e.target.result;
        const lines = text.split('\n').map(l => l.trim()).filter(l => l);
        if (Array.isArray(targetIds)) { // For regression
            document.getElementById(targetIds[0]).value = lines.map(l => l.split(',')[0]).join(', ');
            document.getElementById(targetIds[1]).value = lines.map(l => l.split(',')[1]).join(', ');
        } else { // For stats
            document.getElementById(targetIds).value = lines.join(', ');
        }
    };
    reader.readAsText(file);
}
// --- Base-N Programming Logic ---
function setBase(base) {
    currentBase = base;
    const names = {16: 'HEX', 10: 'DEC', 8: 'OCT', 2: 'BIN'};
    document.getElementById("base-mode-indicator").innerText = names[base];
    document.querySelectorAll(".base-selector-row button").forEach(b => b.classList.remove("active-base"));
    document.getElementById(`base-${names[base].toLowerCase()}`).classList.add("active-base");
    document.querySelectorAll(".hex-btn").forEach(b => b.disabled = base !== 16);
    document.querySelectorAll(".base-digit").forEach(b => {
        let val = parseInt(b.innerText);
        b.disabled = (base === 2 && val > 1) || (base === 8 && val > 7);
    });
    clearDisplay(); 
}
function appendHex(char) { if(currentBase === 16) appendValue(char); }
function appendBitwise(op) { display.value += ` ${op} `; }
function handleNot() {
    let val = parseInt(display.value, currentBase);
    if(!isNaN(val)) display.value = (~val).toString(currentBase).toUpperCase();
}
function calculateBaseN() {
    try {
        let expr = display.value;
        let terms = expr.split(/\s+/);
        let jsExpr = terms.map(t => {
            if(['&','|','^','<<','>>','+','-','*','/','÷','×'].includes(t)) return t === '×'? '*': t==='÷'? '/': t;
            return `parseInt("${t}", ${currentBase})`;
        }).join(" ");
        let result = Function('"use strict"; return (' + jsExpr + ')')();
        display.value = (result >>> 0).toString(currentBase).toUpperCase();
    } catch { display.value = "Error"; }
}

// --- Universal Conversion Logic ---
const conversionRates = {
    length: { inch: 1, cm: 2.54, mile: 0.0000157828, km: 0.0000254 },
    weight: { lb: 1, kg: 0.453592, oz: 16, g: 453.592 },
    data: { MB: 1, GB: 0.0009765625, TB: 0.00000095367 },
    currency: { USD: 1, EUR: 0.92, GBP: 0.78, INR: 83.50 }
};
function updateConverterUnits() {
    let cat = document.getElementById("convert-category").value;
    let from = document.getElementById("convert-from"); let to = document.getElementById("convert-to");
    from.innerHTML = ""; to.innerHTML = "";
    if(cat === "temp") {
        let units = ["Celsius", "Fahrenheit", "Kelvin"];
        units.forEach(u => { from.options.add(new Option(u, u)); to.options.add(new Option(u, u)); });
    } else {
        Object.keys(conversionRates[cat]).forEach(u => { from.options.add(new Option(u.toUpperCase(), u)); to.options.add(new Option(u.toUpperCase(), u)); });
    }
    runConversion();
}
function runConversion() {
    let cat = document.getElementById("convert-category").value;
    let from = document.getElementById("convert-from").value; let to = document.getElementById("convert-to").value;
    let val = parseFloat(document.getElementById("convert-input").value); let output = document.getElementById("convert-result");
    if (isNaN(val)) { output.innerText = "0.00"; return; }
    if(cat === "temp") {
        if(from === to) output.innerText = val;
        else if(from === "Celsius" && to === "Fahrenheit") output.innerText = ((val * 9/5) + 32).toFixed(2);
        else if(from === "Celsius" && to === "Kelvin") output.innerText = (val + 273.15).toFixed(2);
        else if(from === "Fahrenheit" && to === "Celsius") output.innerText = ((val - 32) * 5/9).toFixed(2);
    } else {
        output.innerText = (val / conversionRates[cat][from] * conversionRates[cat][to]).toLocaleString(undefined, {maximumFractionDigits: 5});
    }
}

// --- Matrix Lab Processor ---
function buildMatrixInputs() {
    let size = parseInt(document.getElementById("matrix-size").value);
    let container = document.getElementById("matrix-grid-container");
    container.style.gridTemplateColumns = `repeat(${size}, 1fr)`; container.innerHTML = "";
    for (let i = 0; i < size * size; i++) {
        let input = document.createElement("input"); input.type = "number"; input.className = "matrix-cell"; input.value = "0";
        container.appendChild(input);
    }
}
function runMatrixOp(op) {
    let size = parseInt(document.getElementById("matrix-size").value);
    let cells = document.querySelectorAll(".matrix-cell");
    let out = document.getElementById("matrix-result-container");
    let m = [];
    for(let i=0; i<size; i++) { m.push([]); for(let j=0; j<size; j++) m[i].push(parseFloat(cells[i*size + j].value || 0)); }
    if (op === 'det') {
        out.innerText = `Determinant = ${math.det(m)}`;
    } else if (op === 'inv') {
        try {
            let inv = math.inv(m);
            out.innerText = "Inverse Matrix:\n" + math.format(inv, {precision: 4});
        } catch { out.innerText = "Matrix is Singular (No Inverse)"; }
    }
}

// --- Legacy Base Solver & Financial Modules ---
function runStats(op) {
    let raw = document.getElementById("stats-input").value;
    let arr = raw.split(",").map(n => parseFloat(n.trim())).filter(n => !isNaN(n));
    let out = document.getElementById("solver-output"); if(!arr.length) return out.innerText = "Invalid inputs";
    if(op === 'sum') out.innerText = `Sum = ${math.sum(arr)}`;
    if(op === 'mean') out.innerText = `Mean = ${math.mean(arr).toFixed(4)}`;
    if(op === 'median') out.innerText = `Median = ${math.median(arr)}`;
    if(op === 'std') out.innerText = `Std Dev = ${math.std(arr).toFixed(4)}`;
}
function solveQuadratic() {
    let a = parseFloat(document.getElementById("quad-a").value);
    let b = parseFloat(document.getElementById("quad-b").value);
    let c = parseFloat(document.getElementById("quad-c").value);
    let out = document.getElementById("solver-output");
    let disc = b*b - 4*a*c;
    if(disc > 0) out.innerText = `x1 = ${((-b + Math.sqrt(disc))/(2*a)).toFixed(3)}, x2 = ${((-b - Math.sqrt(disc))/(2*a)).toFixed(3)}`;
    else if(disc === 0) out.innerText = `Double Root x = ${(-b / (2*a)).toFixed(3)}`;
    else out.innerText = "Roots are Complex/Imaginary";
}
function solveLinearSystem() {
    let a1 = parseFloat(document.getElementById("lin-a1").value), b1 = parseFloat(document.getElementById("lin-b1").value), c1 = parseFloat(document.getElementById("lin-c1").value);
    let a2 = parseFloat(document.getElementById("lin-a2").value), b2 = parseFloat(document.getElementById("lin-b2").value), c2 = parseFloat(document.getElementById("lin-c2").value);
    let out = document.getElementById("solver-output");
    let det = a1*b2 - b1*a2; if(det === 0) return out.innerText = "No Unique Solution Available";
    out.innerText = `x = ${((c1*b2 - b1*c2)/det).toFixed(3)}, y = ${((a1*c2 - c1*a2)/det).toFixed(3)}`;
}
function switchSubFinance(sub) { ['loan', 'tvm', 'split'].forEach(s => { document.getElementById(`sub-panel-${s}`).classList.toggle('hidden', s !== sub); document.getElementById(`sub-tab-${s}`).classList.toggle('active', s === sub); }); }
function calculateMortgage() {
    let p = parseFloat(document.getElementById("loan-amount").value); let r = parseFloat(document.getElementById("loan-rate").value) / 100 / 12; let n = parseFloat(document.getElementById("loan-term").value) * 12;
    let out = document.getElementById("finance-output"); let m = (p * r * Math.pow(1+r, n)) / (Math.pow(1+r, n) - 1);
    out.innerText = isNaN(m) ? "Invalid input variables" : `Monthly Payment: $${m.toFixed(2)}`;
}

function solveTVM(solveFor) {
    let n = parseFloat(document.getElementById('tvm-n').value);
    let iy = parseFloat(document.getElementById('tvm-iy').value);
    let pv = parseFloat(document.getElementById('tvm-pv').value);
    let pmt = parseFloat(document.getElementById('tvm-pmt').value);
    let fv = parseFloat(document.getElementById('tvm-fv').value);
    const i = iy / 100 / 12; // Assuming monthly compounding

    let result;
    if (solveFor === 'fv') result = - (pv * Math.pow(1 + i, n) + pmt * (Math.pow(1 + i, n) - 1) / i);
    else if (solveFor === 'pv') result = - (fv + pmt * (Math.pow(1 + i, n) - 1) / i) / Math.pow(1 + i, n);
    else if (solveFor === 'pmt') result = - (pv * Math.pow(1 + i, n) + fv) / ((Math.pow(1 + i, n) - 1) / i);
    else if (solveFor === 'n') result = Math.log((-fv * i + pmt) / (pv * i + pmt)) / Math.log(1 + i);
    else { document.getElementById(`tvm-${solveFor}`).value = "N/A"; return; } // I/Y is complex, requires iteration
    document.getElementById(`tvm-${solveFor}`).value = result.toFixed(2);
}

function calculateSplitBill() {
    let total = parseFloat(document.getElementById("bill-amount").value); let tip = parseFloat(document.getElementById("bill-tip").value) / 100; let people = parseInt(document.getElementById("bill-people").value || 1);
    let out = document.getElementById("finance-output"); let finalPay = (total + (total * tip)) / people;
    out.innerText = isNaN(finalPay) ? "Invalid inputs" : `Per Person: $${finalPay.toFixed(2)}`;
}

// --- App Overlay & Component Configurations ---
function openExplainModal() { if (!display.value || display.value === "Error") return; document.getElementById("explanation-modal").classList.remove("hidden"); explainExpression(); }
function closeExplainModal() { document.getElementById("explanation-modal").classList.add("hidden"); }
function openConstantsModal() { document.getElementById("constants-modal").classList.remove("hidden"); }
function closeConstantsModal() { document.getElementById("constants-modal").classList.add("hidden"); }
function injectConstant(val) { appendValue(val); closeConstantsModal(); }
function updateMemoryIndicator() { document.getElementById("memory-indicator").classList.toggle("hidden", memoryValue === 0); }
function clearMemory() { memoryValue = 0; updateMemoryIndicator(); }
function recallMemory() { display.value = memoryValue; updateLatexPreview(); }
function addToMemory() { let val = evaluateExpression(display.value || "0"); if(val !== "Error") { memoryValue += val; updateMemoryIndicator(); } }
function subtractFromMemory() { let val = evaluateExpression(display.value || "0"); if(val !== "Error") { memoryValue -= val; updateMemoryIndicator(); } }

function pushHistory(expr, res) {
    const container = document.getElementById("history-log-container"); const emptyMsg = container.querySelector(".empty-msg"); if (emptyMsg) emptyMsg.remove();
    const item = document.createElement("div"); item.className = "history-item";
    item.innerHTML = `<div class="hist-expr">${expr}</div><div class="hist-res">${res}</div>`;
    item.onclick = () => { display.value = res; historyDisplay.innerText = expr + " ="; updateLatexPreview(); };
    container.insertBefore(item, container.firstChild);
}
function clearHistoryLog() { document.getElementById("history-log-container").innerHTML = '<p class="empty-msg">No history recorded yet</p>'; historyDisplay.innerText = ""; }
function toggleTheme() {
    const root = document.documentElement; const next = root.getAttribute("data-theme") === "dark" ? "light" : "dark";
    root.setAttribute("data-theme", next); document.getElementById("theme-toggle").innerText = next === "dark" ? "🌙" : "☀️";
}

// --- Keyboard Input Mapping Hooks ---
document.addEventListener("keydown", (e) => {
    const isTyping = document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'TEXTAREA';
    if (currentActiveMode === 'sci' || currentActiveMode === 'base-n') {
        if (isTyping && document.activeElement.id !== 'display') return;
        if (e.key >= "0" && e.key <= "9") appendValue(e.key);
        if (e.key === ".") appendValue(".");
        if (e.key === "+") appendValue("+");
        if (e.key === "-") appendValue("-");
        if (e.key === "*") appendValue("×");
        if (e.key === "/") appendValue("÷");
        if (e.key === "(") appendValue("(");
        if (e.key === ")") appendValue(")");
        if (e.key.toLowerCase() === "p") appendPi();
        if (e.key.toLowerCase() === "s") handleTrig('sin');
        if (e.key.toLowerCase() === "c") handleTrig('cos');
        if (e.key.toLowerCase() === "t") handleTrig('tan');
        if (e.key === "Enter" || e.key === "=") { e.preventDefault(); currentActiveMode==='sci'? calculate(): calculateBaseN(); }
        if (e.key === "Backspace") deleteLast();
        if (e.key === "Escape") clearDisplay();
    }
});