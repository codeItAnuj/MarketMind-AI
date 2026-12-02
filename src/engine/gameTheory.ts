import { GameTheoryAnalysis, PayoffCell } from '../types/market';

export interface PayoffPair {
  row: number;
  col: number;
}

/**
 * Mathematically verifies Pure-Strategy Nash Equilibria, Mixed-Strategy Nash Equilibria (for 2x2 games),
 * Dominant Strategies, and Pareto Optimal Outcomes for a Bimatrix Game.
 * Never claims a Nash Equilibrium exists or is unique unless verified mathematically.
 */
export function analyzeBimatrixGame(params: {
  gameName: string;
  rowPlayerName: string;
  colPlayerName: string;
  rowActions: string[];
  colActions: string[];
  payoffs: PayoffPair[][];
}): GameTheoryAnalysis {
  const { gameName, rowPlayerName, colPlayerName, rowActions, colActions, payoffs } = params;
  const numRows = rowActions.length;
  const numCols = colActions.length;

  // 1. Identify best responses for Row Player (given each col j) and Col Player (given each row i)
  const maxRowForCol: number[] = new Array(numCols).fill(-Infinity);
  for (let j = 0; j < numCols; j++) {
    for (let i = 0; i < numRows; i++) {
      if (payoffs[i][j].row > maxRowForCol[j]) {
        maxRowForCol[j] = payoffs[i][j].row;
      }
    }
  }

  const maxColForRow: number[] = new Array(numRows).fill(-Infinity);
  for (let i = 0; i < numRows; i++) {
    for (let j = 0; j < numCols; j++) {
      if (payoffs[i][j].col > maxColForRow[i]) {
        maxColForRow[i] = payoffs[i][j].col;
      }
    }
  }

  const matrix: PayoffCell[][] = [];
  const pureNashEquilibria: {
    rowAction: string;
    colAction: string;
    rowPayoff: number;
    colPayoff: number;
  }[] = [];

  for (let i = 0; i < numRows; i++) {
    const rowCells: PayoffCell[] = [];
    for (let j = 0; j < numCols; j++) {
      const cell = payoffs[i][j];
      const isRowBestResponse = Math.abs(cell.row - maxRowForCol[j]) < 1e-9;
      const isColBestResponse = Math.abs(cell.col - maxColForRow[i]) < 1e-9;
      const isPureNash = isRowBestResponse && isColBestResponse;

      if (isPureNash) {
        pureNashEquilibria.push({
          rowAction: rowActions[i],
          colAction: colActions[j],
          rowPayoff: cell.row,
          colPayoff: cell.col,
        });
      }

      rowCells.push({
        rowAction: rowActions[i],
        colAction: colActions[j],
        rowPayoff: cell.row,
        colPayoff: cell.col,
        isPureNash,
      });
    }
    matrix.push(rowCells);
  }

  // 2. Verify strictly dominant strategies
  let rowDominant: string | null = null;
  for (let i = 0; i < numRows; i++) {
    let strictlyDominatesAll = true;
    for (let other = 0; other < numRows; other++) {
      if (other === i) continue;
      for (let j = 0; j < numCols; j++) {
        if (payoffs[i][j].row <= payoffs[other][j].row) {
          strictlyDominatesAll = false;
          break;
        }
      }
    }
    if (strictlyDominatesAll) {
      rowDominant = rowActions[i];
      break;
    }
  }

  let colDominant: string | null = null;
  for (let j = 0; j < numCols; j++) {
    let strictlyDominatesAll = true;
    for (let other = 0; other < numCols; other++) {
      if (other === j) continue;
      for (let i = 0; i < numRows; i++) {
        if (payoffs[i][j].col <= payoffs[i][other].col) {
          strictlyDominatesAll = false;
          break;
        }
      }
    }
    if (strictlyDominatesAll) {
      colDominant = colActions[j];
      break;
    }
  }

  // 3. Identify Pareto Optimal outcomes
  const paretoOptimalCells: { rowAction: string; colAction: string }[] = [];
  for (let i = 0; i < numRows; i++) {
    for (let j = 0; j < numCols; j++) {
      const candidate = payoffs[i][j];
      let isDominated = false;
      for (let r = 0; r < numRows; r++) {
        for (let c = 0; c < numCols; c++) {
          const alt = payoffs[r][c];
          const strictlyBetterForOne =
            (alt.row > candidate.row && alt.col >= candidate.col) ||
            (alt.col > candidate.col && alt.row >= candidate.row);
          if (strictlyBetterForOne) {
            isDominated = true;
            break;
          }
        }
        if (isDominated) break;
      }
      if (!isDominated) {
        paretoOptimalCells.push({ rowAction: rowActions[i], colAction: colActions[j] });
      }
    }
  }

  // 4. For 2x2 games, analytically compute interior Mixed-Strategy Nash Equilibrium if it exists
  let mixedNashEquilibrium: GameTheoryAnalysis['mixedNashEquilibrium'] = undefined;
  if (numRows === 2 && numCols === 2) {
    // Row payoffs: A = [[a11, a12], [a21, a22]]
    // Col payoffs: B = [[b11, b12], [b21, b22]]
    const a11 = payoffs[0][0].row;
    const a12 = payoffs[0][1].row;
    const a21 = payoffs[1][0].row;
    const a22 = payoffs[1][1].row;

    const b11 = payoffs[0][0].col;
    const b12 = payoffs[0][1].col;
    const b21 = payoffs[1][0].col;
    const b22 = payoffs[1][1].col;

    // Col player mixes with q = P(colAction 0) to make Row player indifferent:
    // q * a11 + (1-q) * a12 = q * a21 + (1-q) * a22  => q * (a11 - a21 - a12 + a22) = a22 - a12
    const denomQ = a11 - a21 - a12 + a22;
    // Row player mixes with p = P(rowAction 0) to make Col player indifferent:
    // p * b11 + (1-p) * b21 = p * b12 + (1-p) * b22  => p * (b11 - b12 - b21 + b22) = b22 - b21
    const denomP = b11 - b12 - b21 + b22;

    if (Math.abs(denomQ) > 1e-9 && Math.abs(denomP) > 1e-9) {
      const q = (a22 - a12) / denomQ;
      const p = (b22 - b21) / denomP;

      if (p > 0 && p < 1 && q > 0 && q < 1) {
        const expectedRowPayoff =
          p * q * a11 + p * (1 - q) * a12 + (1 - p) * q * a21 + (1 - p) * (1 - q) * a22;
        const expectedColPayoff =
          p * q * b11 + p * (1 - q) * b12 + (1 - p) * q * b21 + (1 - p) * (1 - q) * b22;

        mixedNashEquilibrium = {
          exists: true,
          rowProbabilities: [Number(p.toFixed(3)), Number((1 - p).toFixed(3))],
          colProbabilities: [Number(q.toFixed(3)), Number((1 - q).toFixed(3))],
          expectedRowPayoff: Number(expectedRowPayoff.toFixed(2)),
          expectedColPayoff: Number(expectedColPayoff.toFixed(2)),
          verificationNote: `Interior Mixed Nash Equilibrium verified via indifference conditions: P(${rowActions[0]})=${(p * 100).toFixed(1)}%, P(${colActions[0]})=${(q * 100).toFixed(1)}%.`,
        };
      }
    }

    if (!mixedNashEquilibrium) {
      mixedNashEquilibrium = {
        exists: false,
        rowProbabilities: [],
        colProbabilities: [],
        expectedRowPayoff: 0,
        expectedColPayoff: 0,
        verificationNote:
          pureNashEquilibria.length > 0
            ? 'No strictly interior mixed equilibrium (0 < p, q < 1); equilibrium is achieved in pure strategies.'
            : 'Degenerate indifference denominator; no interior mixed strategy equilibrium verified.',
      };
    }
  }

  return {
    gameName,
    rowPlayerName,
    colPlayerName,
    rowActions,
    colActions,
    matrix,
    pureNashEquilibria,
    mixedNashEquilibrium,
    paretoOptimalCells,
    dominantStrategies: {
      rowDominant,
      colDominant,
    },
  };
}

export const PRESET_MARKET_GAMES = [
  {
    id: 'liquidity_prisoner_dilemma',
    gameName: 'Predatory Front-Running vs Liquidity Provision (Prisoner’s Dilemma)',
    rowPlayerName: 'Institutional Algobot A',
    colPlayerName: 'Institutional Algobot B',
    rowActions: ['Provide Liquidity (Cooperate)', 'Front-Run Order Book (Defect)'],
    colActions: ['Provide Liquidity (Cooperate)', 'Front-Run Order Book (Defect)'],
    payoffs: [
      [
        { row: 6, col: 6 },
        { row: 1, col: 9 },
      ],
      [
        { row: 9, col: 1 },
        { row: 3, col: 3 },
      ],
    ],
  },
  {
    id: 'momentum_stag_hunt',
    gameName: 'Breakout Trend Coordination (Stag Hunt)',
    rowPlayerName: 'Trend-Following Agent',
    colPlayerName: 'Reinforcement Learning Agent',
    rowActions: ['Commit Capital to Breakout', 'Hedge in Cash Bills'],
    colActions: ['Commit Capital to Breakout', 'Hedge in Cash Bills'],
    payoffs: [
      [
        { row: 8, col: 8 },
        { row: 0, col: 5 },
      ],
      [
        { row: 5, col: 0 },
        { row: 4, col: 4 },
      ],
    ],
  },
  {
    id: 'arbitrage_matching_pennies',
    gameName: 'High-Frequency Order Flow Spoofing (Zero-Sum Mixed Game)',
    rowPlayerName: 'Aggressive Momentum Trader',
    colPlayerName: 'Statistical Contrarian Maker',
    rowActions: ['Aggressive Ask Sweep', 'Hidden Iceberg Bid'],
    colActions: ['Widen Ask Spread', 'Fade Into Bid'],
    payoffs: [
      [
        { row: 4, col: -4 },
        { row: -3, col: 3 },
      ],
      [
        { row: -2, col: 2 },
        { row: 5, col: -5 },
      ],
    ],
  },
];
