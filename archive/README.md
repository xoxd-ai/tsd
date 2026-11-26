# Archive

`v0/` holds TSd 0.2.0 as it stood at commit `3acf9e5`. That release translated
text at run time. A Vite plugin rewrote HTML, a gRPC and Express server called
LibreTranslate, results were cached in Redis or on disk, and Envoy discovery
found the service.

TSd v1 replaces it with a compile-time typed catalogue (see the root README).
The LibreTranslate step survives only as the build-time `tsd draft` command.
Nothing in `v0/` is built, tested or published. Bazel ignores this folder.

Linear: TIN-8889.
