// src/utils/financeMath.js

export const calculateProjections = (currentSavings, monthlyRate, months = 12) => {
  const projections = [];
  for (let i = 1; i <= months; i++) {
    projections.push({
      month: i,
      total: currentSavings + (monthlyRate * i),
      label: `Mese ${i}`
    });
  }
  return projections;
};