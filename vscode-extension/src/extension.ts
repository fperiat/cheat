import { spawn } from "node:child_process";
import * as vscode from "vscode";
import { PythonExtension } from "@vscode/python-extension";
import { activate as activateLegacyExtension } from "./legacyExtension";

/**
 * Check whether the selected Python interpreter can import the Cheat package.
 *
 * @param interpreter Executable path returned by the Python extension API.
 * @returns Whether the interpreter can import the package.
 * @throws If the interpreter cannot be started or exits unexpectedly.
 */
function isCheatLibraryInstalled(interpreter: string): Promise<boolean> {
  return new Promise((resolve, reject) => {
    const childProcess = spawn(
      interpreter,
      [
        "-c",
        'import importlib.util, sys; sys.exit(0 if importlib.util.find_spec("cheat") else 3)',
      ],
      { windowsHide: true }
    );
    let stderr = "";

    childProcess.stderr.setEncoding("utf8");
    childProcess.stderr.on("data", (chunk: string) => {
      stderr += chunk;
    });
    childProcess.once("error", reject);
    childProcess.once("close", (code) => {
      if (code === 0) {
        resolve(true);
      } else if (code === 3) {
        resolve(false);
      } else {
        reject(
          new Error(
            stderr.trim() || `Python exited with code ${code ?? "unknown"}.`
          )
        );
      }
    });
  });
}

/**
 * Activate the Cheat language features and register the Python environment check.
 *
 * @param context VS Code extension lifecycle context.
 * @returns Nothing.
 */
export function activate(context: vscode.ExtensionContext): void {
  activateLegacyExtension(context);

  const checkLibraryCommand = vscode.commands.registerCommand(
    "cheat.checkPythonLibrary",
    async () => {
      try {
        const pythonApi = await PythonExtension.api();
        const resource = vscode.window.activeTextEditor?.document.uri;
        const activeEnvironment =
          pythonApi.environments.getActiveEnvironmentPath(resource);
        const environment = activeEnvironment
          ? await pythonApi.environments.resolveEnvironment(activeEnvironment)
          : undefined;
        const interpreterUri = environment?.executable.uri;
        const interpreter = interpreterUri?.fsPath;

        if (!interpreter) {
          await vscode.window.showErrorMessage(
            "No active Python interpreter is available. Select one with the Python extension and try again."
          );
          return;
        }

        const installed = await isCheatLibraryInstalled(interpreter);
        if (installed) {
          await vscode.window.showInformationMessage(
            "The Cheat Python library is installed in the active environment."
          );
        } else {
          await vscode.window.showWarningMessage(
            "The Cheat Python library is not installed in the active environment."
          );
        }
      } catch (error) {
        const message =
          error instanceof Error ? error.message : String(error);
        await vscode.window.showErrorMessage(
          `Unable to check the Cheat Python library: ${message}`
        );
      }
    }
  );

  context.subscriptions.push(checkLibraryCommand);
}
