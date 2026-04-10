import time


class ExponentialBackoff:
    def __init__(self, base_seconds: float = 0.5, max_seconds: float = 5.0) -> None:
        self.base_seconds = base_seconds
        self.max_seconds = max_seconds

    def sleep(self, failures: int) -> None:
        delay = min(self.base_seconds * (2 ** max(0, failures - 1)), self.max_seconds)
        time.sleep(delay)
