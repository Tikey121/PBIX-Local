"""Check the PE signature and pass its CMS content to the Windows build checks."""
import base64
from pathlib import Path
import sys

import lief


def verified_signature(path: Path) -> bytes:
    pe = lief.PE.parse(str(path))
    if not pe or len(pe.signatures) != 1:
        raise ValueError(f"Expected one embedded Authenticode signature in {path.name}")
    signature = pe.signatures[0]
    if signature.digest_algorithm != lief.PE.ALGORITHMS.SHA_256:
        raise ValueError(f"Expected a SHA-256 PE signature in {path.name}")
    status = pe.verify_signature()
    if status != lief.PE.Signature.VERIFICATION_FLAGS.OK:
        raise ValueError(f"Invalid Authenticode signature in {path.name}: {status}")
    return bytes(signature.raw_der)


if __name__ == "__main__":
    print(base64.b64encode(verified_signature(Path(sys.argv[1]))).decode("ascii"))
