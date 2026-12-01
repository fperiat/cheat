Hosting and custom domains
==========================

The repository is configured to build this Sphinx documentation on
`Read the Docs <https://readthedocs.org/>`_. To publish it:

#. Import ``fperiat/cheat`` as a project in your Read the Docs account.
#. Build the project using the checked-in ``.readthedocs.yaml`` configuration.
#. Open the project dashboard and confirm that the latest build succeeded.

Connecting a custom domain
--------------------------

The custom documentation hostname for this project is
``docs.cheat-code.space``. You need to own the domain and be able to edit its
DNS records. In the Read the Docs project dashboard:

#. Open the project's **Admin > Domains** page and add
   ``docs.cheat-code.space``. Mark it as the canonical domain.
#. Copy the exact CNAME target shown in the Read the Docs domain settings and
   add it at your DNS provider. Do not guess the target before the domain has
   been added to the project. If you use Cloudflare, turn off its proxy for
   this CNAME record.
#. Wait for DNS propagation. Read the Docs provisions HTTPS automatically
   after the DNS record points to its service.

The custom hostname must be registered in Read the Docs as well as in DNS; a
DNS record alone does not connect it to the documentation project. Sphinx uses
``READTHEDOCS_CANONICAL_URL`` when Read the Docs provides it, and otherwise
uses the configured hostname as the generated site's base URL. See Read the
Docs' `custom-domain guide
<https://docs.readthedocs.com/platform/stable/guides/custom-domains.html>`_ for
the current account and DNS setup steps.
