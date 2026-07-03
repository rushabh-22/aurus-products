"""
Linear Django shell demo for the Nexus supply-chain schema.

Run inside the backend container with:
python manage.py shell < /app/products/modules/nexus/demo_shell_script.py

Or from an interactive shell with:
exec(open("/app/products/modules/nexus/demo_shell_script.py").read())
"""

from products.modules.nexus.orm_demo import run_demo


print("Running Nexus Django ORM demo...")
print("This will create the mismatch + return scenario and print the FK + matching proof.")

run_demo(include_perfect_match=False)

print("")
print("Demo complete.")
