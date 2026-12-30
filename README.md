# Éloïse

Éloïse is an independent chess engine for standard chess. This source release includes its JavaScript board, search, evaluation, embedded three-piece endgame data, UCI command-line interface, and a reproducible search benchmark. It uses Node.js 24 with no npm dependencies.

## Run the engine

Configure a UCI-compatible chess GUI to run Node.js with the absolute path to `cli/uci.mjs` as its argument. To try it from a terminal, run `node cli/uci.mjs` and enter:

```text
uci
isready
position startpos
go nodes 2000
```

Wait for `bestmove`, then enter `quit` when finished. The chess GUI handles game adjudication.

## Verify and benchmark

```sh
node --test tests/*.mjs
node bench/search.mjs
```

The benchmark uses six fixed positions. It measures search behavior on those workloads and does not establish an Elo rating. The endgame data can be regenerated with the source in `bench/three/` and `bench/kpk/`. Run the encode scripts from the repository root.

The optional browser app, bundled opponents, compiled WebAssembly files, and separate binary endgame tables are outside this source release. Positions that need the optional tables fall back to ordinary search.

## License

Éloïse is distributed under the [GNU General Public License, version 3](LICENSE).
