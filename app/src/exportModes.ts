// Keep the other exporters available for regression tests and future work.
// This is a build option, independent of report contents, URLs and storage.
export const allHtmlExports = import.meta.env.MODE === 'all-exports'
