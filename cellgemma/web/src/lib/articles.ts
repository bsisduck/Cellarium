export type Article = {
  slug: string;
  title: string;
  description: string;
  category: string;
  sections: { title: string; paragraphs: string[] }[];
  sources: { title: string; url: string }[];
};

const modelCard = { title: 'CellGemma E4B model card', url: 'https://huggingface.co/google/cellgemma-e4b' };
export const articles: Article[] = [
  {
    slug: 'cellgemma-is-not-a-chatbot',
    title: 'What CellGemma predicts',
    description: 'Learn what goes into a prediction and how the notebook fits into your study.',
    category: 'Getting started',
    sections: [
      { title: 'The starting point', paragraphs: [
        'CellGemma represents a cell as an ordered sequence of active genes. Google extended the model vocabulary with dedicated gene tokens. The supplied control, a dataset-specific expected response and a description of the experimental condition provide context.',
        'Cellarium currently exposes two pairings. A drug response uses Tahoe. A gene knockdown uses K562. The decoder follows your choice even when you import a control file. Choosing an experiment does not run the model.',
      ] },
      { title: 'A ranked list becomes a table', paragraphs: [
        'The model generates signed gene symbols. The decoder uses their order and the baseline to estimate expression. Look for an output limit warning before reading the table. A partial list can lead to misleading comparisons.',
        'The synthetic example uses invented numbers for eight fictional genes. It lets you practice reading the chart and checking the export without installing a model.',
      ] },
      { title: 'Put the result in context', paragraphs: [
        'Write down what you expected before looking at a result. In Study, attach the result JSON to your note. Preserve the full export separately, since the note keeps a short snapshot.',
        'The optional Study tools can explain a selected passage or generate questions with a compatible text model. Review the exact passage and check the response against your source. Model-generated explanations are unverified.',
      ] },
    ],
    sources: [modelCard, { title: 'Google DeepMind overview of CellGemma', url: 'https://deepmind.google/models/gemma/cellgemma/' }],
  },
  {
    slug: 'from-gene-ranks-to-expression',
    title: 'From gene ranks to expression',
    description: 'A signed residual and a total expression change can point in opposite directions.',
    category: 'Reading results',
    sections: [
      { title: 'Choose the reference', paragraphs: [
        'Take a fictional gene with a control value of 1.0, a mean baseline of 4.0 and predicted expression of 3.0. Subtract the baseline from the prediction to get a residual of −1.0. Subtract the control instead and the total change is +2.0.',
        'In the model, the mean baseline equals the control plus the decoder’s average shift, floored at zero. A zero residual can still leave a nonzero change from control. In a model export the values use normalized log1p units. The example uses arbitrary units.',
      ] },
      { title: 'Read rank independently', paragraphs: [
        'A residual rank records position among the model’s positive or negative tokens. It does not measure effect size, confidence or statistical significance. Genes without a recognized residual retain the expected baseline. In particular, a missing token in a truncated result is inconclusive.',
      ] },
      { title: 'Use comparison carefully', paragraphs: [
        'Compare runs only if their controls, gene panel, units, experiment type, decoder and mean baseline match. Check settings, provenance and output completeness. If you have matched measurements, import observed final expression in the same units. The chart subtracts the matching control.',
        'A correlation describes agreement in the pattern across genes. Two sets of values can be perfectly correlated while differing substantially in magnitude. Constant vectors have no defined Pearson correlation. A single comparison cannot establish performance on independent data.',
      ] },
    ],
    sources: [modelCard, { title: 'CellGemma technical report', url: 'https://storage.googleapis.com/deepmind-media/gemma/cellgemma-report.pdf' }],
  },
  {
    slug: 'prepare-expression-data',
    title: 'Check an expression file',
    description: 'Confirm the file format, units and decoder before importing an existing dataset.',
    category: 'Data guide',
    sections: [
      { title: 'Check the two columns', paragraphs: [
        'Use a UTF-8 CSV with the header gene,expression and one row per gene. Supply 10 to 30,000 unique gene symbols and stay within 2 MB. The importer trims whitespace and uppercases symbols. It rejects duplicates and empty, negative, nonfinite or out-of-range values.',
        'Only the gene and expression columns belong in this file. Keep patient details, identifiers and free text out of the app.',
      ] },
      { title: 'Confirm the scale and source', paragraphs: [
        'The input contract expects normalized log1p expression between 0 and 100. A range check cannot detect every incorrectly normalized file. Verify units, gene coverage and the source of the control before proceeding.',
        'The dataset-specific mean shift must cover every supplied gene. Recognizing the gene symbols alone cannot establish that the dataset is suitable for the decoder.',
      ] },
      { title: 'Document decisions', paragraphs: [
        'Record the dataset version and preparation steps in a project note. For comparisons with measurements, verify that they match the selected condition, control and gene panel. The app cannot verify that pairing from a two-column file alone.',
      ] },
    ],
    sources: [modelCard],
  },
  {
    slug: 'local-mlx-and-privacy',
    title: 'Where your files and requests go',
    description: 'Follow a browser or Mac experiment from setup to a saved project.',
    category: 'Privacy',
    sections: [
      { title: 'Opening the app', paragraphs: [
        'The Mac app checks local storage on startup. Only an explicit load or download starts model setup. A first download requests model assets from Hugging Face. Subsequent loads can use the completed cache offline.',
        'The website serves static pages and images. A browser prediction requires the separate local companion listening on this computer. The native app communicates with its own engine through a private pipe.',
      ] },
      { title: 'Pairing and notes', paragraphs: [
        'The companion prints a temporary key. Keep it private and disconnect when you finish. Remembering the key for the tab is optional. Only pair from an origin you trust.',
        'Study keeps drafts in memory unless you opt into browser storage or export a project. A study tool sends only the text shown in its request preview to the loopback service you choose. Verify that service’s retention and forwarding behavior first.',
      ] },
      { title: 'Before sharing', paragraphs: [
        'Full result exports include input descriptions, the generated response, control values and metadata. Project files may include notes, sources and result snapshots. Review all fields and file locations, including automatic cloud sync. Keep sensitive files out of public repositories.',
      ] },
    ],
    sources: [{ title: 'MLX framework', url: 'https://github.com/ml-explore/mlx' }, { title: 'MLX language-model tooling', url: 'https://github.com/ml-explore/mlx-lm' }],
  },
];
