const path = require('path');

// Dev-only build for the standalone map preview (_devmap.html). It bundles
// src/_devmap.entry.ts to _devmap.bundle.js at the project root, where
// _devmap.html loads it. The artifact is gitignored; rebuild with
// `npm run build:devmap`.
module.exports = {
  mode: 'development',
  entry: './src/_devmap.entry.ts',
  module: {
    rules: [
      {
        test: /\.ts$/,
        use: 'ts-loader',
        exclude: /node_modules/,
      },
    ],
  },
  resolve: {
    extensions: ['.ts', '.js'],
  },
  output: {
    filename: '_devmap.bundle.js',
    path: path.resolve(__dirname),
  },
  devtool: 'source-map',
};
