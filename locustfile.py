from locust import HttpUser, task, between


class SmartCoffeeUser(HttpUser):
    wait_time = between(0.5, 2)

    @task(3)
    def get_menu(self):
        self.client.get("/api/v1/menu", name="GET /api/v1/menu")

    @task(2)
    def get_orders(self):
        self.client.get("/api/v1/orders", name="GET /api/v1/orders")

    @task(1)
    def load_spa(self):
        self.client.get("/", name="GET /")
