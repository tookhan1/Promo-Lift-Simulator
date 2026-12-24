/** Saves files from the browser. Nothing is sent to a server */

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  // Some browsers read the file a moment later, so do not take it away at once
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function downloadCsvFile(csvContent: string, filename: string): void {
  downloadBlob(new Blob([csvContent], { type: 'text/csv;charset=utf-8;' }), filename);
}
