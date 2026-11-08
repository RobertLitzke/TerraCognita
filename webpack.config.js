const path = require('path');

module.exports = {
  entry: './src/main.ts',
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
    filename: 'bundle.js',
    path: path.resolve(__dirname, 'dist'),
    publicPath: '/dist/',
  },
  devtool: 'source-map',
  devServer: {
    // Serve the project root so index.html, style/, and data/ are all reachable.
    static: {
      directory: path.resolve(__dirname),
    },
    compress: true,
    // Part of the F:\Programming local-dev port scheme: 5200 + 10 * alphabetical
    // index across all web projects (see PROJECTS.md).
    port: 5340,
    hot: true,
  },
};
