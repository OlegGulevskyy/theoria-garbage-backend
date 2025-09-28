import express from "express";
import { spawn } from "child_process";

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware to parse JSON bodies
app.use(express.json());

// The main function to interact with the Stockfish engine
function getStockfishMove(fen, depth = 15) {
  return new Promise((resolve, reject) => {
    // Path to your Stockfish executable - using Node.js to run the JavaScript engine
    const stockfishPath = "node";
    const stockfishArgs = ["./stockfish/src/stockfish-17.1-8e4d048.js"];
    const stockfish = spawn(stockfishPath, stockfishArgs);

    let bestMove = "";

    // Handle engine's output
    stockfish.stdout.on("data", (data) => {
      const output = data.toString();
      console.log(`Stockfish: ${output}`); // Log engine output for debugging

      // The 'bestmove' line is the final output we need
      if (output.startsWith("bestmove")) {
        bestMove = output.split(" ")[1];
        stockfish.stdin.end(); // We got the move, so we can close the input stream
      }
    });

    // Handle errors
    stockfish.stderr.on("data", (data) => {
      console.error(`stderr: ${data}`);
      reject(data.toString());
    });

    // When the process closes, resolve the promise with the best move
    stockfish.on("close", (code) => {
      if (bestMove) {
        resolve(bestMove);
      } else {
        reject(
          `Stockfish process exited with code ${code} without finding a move.`,
        );
      }
    });

    // Send commands to the Stockfish engine
    console.log(`Setting position: position fen ${fen}`);
    stockfish.stdin.write(`position fen ${fen}\n`);
    console.log(`Searching with depth: go depth ${depth}`);
    stockfish.stdin.write(`go depth ${depth}\n`);
  });
}

// Define the API endpoint
app.post("/get-best-move", async (req, res) => {
  const { fen } = req.body;

  if (!fen) {
    return res.status(400).json({ error: "FEN string is required." });
  }

  try {
    const bestMove = await getStockfishMove(fen);
    res.json({ bestMove });
  } catch (error) {
    res
      .status(500)
      .json({ error: "Failed to get move from Stockfish.", details: error });
  }
});

function getStockfishEvaluation(fen, depth = 15) {
  return new Promise((resolve, reject) => {
    const stockfishPath = "node";
    const stockfishArgs = ["./stockfish/src/stockfish-17.1-8e4d048.js"];
    const stockfish = spawn(stockfishPath, stockfishArgs);

    let evaluation = null;

    stockfish.stdout.on("data", (data) => {
      const output = data.toString();
      console.log(`Stockfish: ${output}`);

      // Look for evaluation in the info lines
      const lines = output.split("\n");
      for (const line of lines) {
        if (
          line.includes("info") &&
          line.includes("depth") &&
          line.includes("score")
        ) {
          // Parse centipawn evaluation
          if (line.includes("cp")) {
            const cpMatch = line.match(/score cp (-?\d+)/);
            if (cpMatch) {
              evaluation = {
                type: "centipawns",
                value: parseInt(cpMatch[1]),
                evaluation: parseInt(cpMatch[1]) / 100, // Convert to pawns
              };
            }
          }
          // Parse mate evaluation
          else if (line.includes("mate")) {
            const mateMatch = line.match(/score mate (-?\d+)/);
            if (mateMatch) {
              evaluation = {
                type: "mate",
                value: parseInt(mateMatch[1]),
                evaluation:
                  mateMatch[1] > 0
                    ? `Mate in ${mateMatch[1]}`
                    : `Mated in ${Math.abs(mateMatch[1])}`,
              };
            }
          }
        }
      }

      // End process after getting evaluation at target depth
      if (evaluation && output.includes(`depth ${depth}`)) {
        stockfish.stdin.end();
      }
    });

    stockfish.stderr.on("data", (data) => {
      console.error(`stderr: ${data}`);
      reject(data.toString());
    });

    stockfish.on("close", (code) => {
      if (evaluation) {
        resolve(evaluation);
      } else {
        reject(
          `Stockfish process exited with code ${code} without providing evaluation.`,
        );
      }
    });

    // Send commands to get evaluation
    stockfish.stdin.write(`position fen ${fen}\n`);
    stockfish.stdin.write(`go depth ${depth}\n`);
  });
}

// Add new API endpoint for evaluation
app.post("/get-evaluation", async (req, res) => {
  const { fen, depth } = req.body;

  if (!fen) {
    return res.status(400).json({ error: "FEN string is required." });
  }

  try {
    const evaluation = await getStockfishEvaluation(fen, depth);
    res.json({ evaluation });
  } catch (error) {
    res
      .status(500)
      .json({
        error: "Failed to get evaluation from Stockfish.",
        details: error,
      });
  }
});

// Start the server
app.listen(PORT, () => {
  console.log(`🚀 Stockfish server running on http://localhost:${PORT}`);
});
