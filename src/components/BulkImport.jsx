// src/components/BulkImport.jsx
const handleBulkImport = async (rawText) => {
  // Esempio formato: "20;Cena fuori;cibo"
  const lines = rawText.split('\n');
  lines.forEach(async (line) => {
    const [amount, label, category] = line.split(';');
    await addDoc(collection(db, "transactions"), {
      amount: parseFloat(amount),
      label: label,
      category: category || 'varie',
      date: new Date(),
      type: 'expense'
    });
  });
};