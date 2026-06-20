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
    port: 4100,
    hot: true,
  },
};
