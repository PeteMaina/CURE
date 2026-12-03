/*
 * CURE frontend build.
 *
 * Explicit webpack configuration is deliberate: Vite is avoided,
 * and Create React App is unmaintained. An explicit config keeps the build
 * understandable to a senior JavaScript developer with no proprietary
 * abstraction layer in between.
 */
const path = require('path');
const HtmlWebpackPlugin = require('html-webpack-plugin');
const MiniCssExtractPlugin = require('mini-css-extract-plugin');
const webpack = require('webpack');

const SRC = path.resolve(__dirname, 'src');
const DIST = path.resolve(__dirname, 'dist');
const API_CONFIGURATION = require(path.resolve(__dirname, '../backend/CURE.Api/appsettings.json'));
const apiVersion = API_CONFIGURATION.Api && API_CONFIGURATION.Api.Version;

if (!Number.isInteger(apiVersion) || apiVersion < 1) {
  throw new Error('Api:Version in backend/CURE.Api/appsettings.json must be a positive integer.');
}

module.exports = (env, argv) => {
  const isProduction = argv.mode === 'production';

  // The API base URL is a public value by definition — it ships in the bundle.
  // No secret may ever be injected here.
  const apiBaseUrl = process.env.CURE_API_BASE_URL || `/api/v${apiVersion}`;

  return {
    mode: isProduction ? 'production' : 'development',
    entry: path.join(SRC, 'index.js'),
    output: {
      path: DIST,
      // Content hashing lets the shell be cached aggressively while still
      // guaranteeing users receive new code after a deploy.
      filename: isProduction ? 'assets/[name].[contenthash:8].js' : 'assets/[name].js',
      chunkFilename: isProduction
        ? 'assets/[name].[contenthash:8].chunk.js'
        : 'assets/[name].chunk.js',
      assetModuleFilename: 'assets/[name].[contenthash:8][ext]',
      publicPath: '/',
      clean: true,
    },
    // Real source maps in production so frontend errors remain diagnosable
    // without shipping original sources inline.
    devtool: isProduction ? 'source-map' : 'eval-cheap-module-source-map',
    resolve: {
      extensions: ['.js', '.jsx'],
      alias: {
        '@': SRC,
      },
    },
    module: {
      rules: [
        {
          test: /\.jsx?$/,
          include: SRC,
          use: {
            loader: 'babel-loader',
            options: { cacheDirectory: true },
          },
        },
        {
          // CSS modules for component-scoped styles.
          test: /\.module\.css$/,
          use: [
            isProduction ? MiniCssExtractPlugin.loader : 'style-loader',
            {
              loader: 'css-loader',
              options: {
                importLoaders: 1,
                modules: {
                  localIdentName: isProduction
                    ? 'cure-[hash:base64:6]'
                    : '[name]__[local]',
                },
              },
            },
          ],
        },
        {
          // Global stylesheets: design tokens, resets, print styles.
          test: /\.css$/,
          exclude: /\.module\.css$/,
          use: [isProduction ? MiniCssExtractPlugin.loader : 'style-loader', 'css-loader'],
        },
        {
          test: /\.(png|jpe?g|gif|svg|woff2?|eot|ttf)$/i,
          type: 'asset/resource',
        },
      ],
    },
    plugins: [
      new HtmlWebpackPlugin({
        template: path.resolve(__dirname, 'public', 'index.html'),
        favicon: false,
        minify: isProduction && {
          collapseWhitespace: true,
          removeComments: true,
          keepClosingSlash: true,
        },
      }),
      new webpack.DefinePlugin({
        'process.env.NODE_ENV': JSON.stringify(isProduction ? 'production' : 'development'),
        'process.env.CURE_API_BASE_URL': JSON.stringify(apiBaseUrl),
        'process.env.CURE_DEV_TENANT_ID': JSON.stringify(process.env.CURE_DEV_TENANT_ID || '00000000-0000-0000-0000-000000000001'),
        'process.env.CURE_DEV_USER_ID': JSON.stringify(process.env.CURE_DEV_USER_ID || '00000000-0000-0000-0000-000000000002'),
        'process.env.CURE_OIDC_AUTHORITY': JSON.stringify(process.env.CURE_OIDC_AUTHORITY || ''),
        'process.env.CURE_OIDC_CLIENT_ID': JSON.stringify(process.env.CURE_OIDC_CLIENT_ID || ''),
        'process.env.CURE_OIDC_SCOPE': JSON.stringify(process.env.CURE_OIDC_SCOPE || 'openid profile email cure-api'),
      }),
      ...(isProduction
        ? [
            new MiniCssExtractPlugin({
              filename: 'assets/[name].[contenthash:8].css',
              chunkFilename: 'assets/[name].[contenthash:8].chunk.css',
            }),
          ]
        : []),
    ],
    optimization: {
      splitChunks: {
        chunks: 'all',
        cacheGroups: {
          // MUI and Emotion are large and stable — isolating them keeps the
          // vendor chunk cacheable across application deploys.
          mui: {
            test: /[\\/]node_modules[\\/](@mui|@emotion)[\\/]/,
            name: 'vendor-mui',
            priority: 20,
            reuseExistingChunk: true,
          },
          vendor: {
            test: /[\\/]node_modules[\\/]/,
            name: 'vendor',
            priority: 10,
            reuseExistingChunk: true,
          },
        },
      },
      runtimeChunk: isProduction ? 'single' : false,
    },
    performance: {
      // Budgets are advisory during the build; real numbers come from the
      // route-level metrics.
      hints: isProduction ? 'warning' : false,
      maxEntrypointSize: 900 * 1024,
      maxAssetSize: 900 * 1024,
    },
    stats: 'errors-warnings',
    devServer: {
      port: Number(process.env.PORT || 3000),
      // Every client route must resolve to the shell so deep links work.
      historyApiFallback: true,
      hot: true,
      client: { overlay: { errors: true, warnings: false } },
      proxy: [
        {
          context: ['/api'],
          target: process.env.CURE_API_PROXY || 'http://localhost:8080',
          changeOrigin: true,
        },
      ],
    },
  };
};
