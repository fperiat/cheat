Installation
============

Cheat consists of a Python library and a Visual Studio Code extension. Install
the parts you need.

Python library
--------------

The library requires Python 3.10 or later. From a clone of the repository, run:

.. code-block:: console

   python -m pip install -e python-lib

To install the test dependencies as well:

.. code-block:: console

   python -m pip install -e "python-lib[test]"

The library can also be installed directly from the GitHub repository:

.. code-block:: console

   python -m pip install "git+https://github.com/fperiat/cheat.git#subdirectory=python-lib"

Visual Studio Code extension
----------------------------

Install **Cheat Language Support** from a `.vsix` package, or run the extension
from a repository checkout:

.. code-block:: console

   cd vscode-extension
   npm ci
   code .

Open the extension project in Visual Studio Code and press :kbd:`F5` to launch
an Extension Development Host. The extension requires the Microsoft Python
extension. Install the Cheat Python library in the Python environment selected
by that extension.

To choose a different Python executable, set ``cheat.pythonPath`` in VS Code
settings. Its default value is ``python``.
