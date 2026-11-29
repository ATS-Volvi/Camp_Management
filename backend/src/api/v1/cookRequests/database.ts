import Database from '../../../../config/dbConn';

class CookRequestsDatabase {
    static async getCookRequests(filters: any) {
        const pool = Database.getPool();
        const { camp_id, status } = filters;
        let query = `
            SELECT r.*, json_build_object('name', c.name) as camps
            FROM cook_requests r
            LEFT JOIN camps c ON r.camp_id = c.id
        `;
        const values: any[] = [];
        const conditions: string[] = [];

        if (camp_id) {
            values.push(camp_id);
            conditions.push(`r.camp_id = $${values.length}`);
        }
        if (status) {
            values.push(status);
            conditions.push(`r.status = $${values.length}`);
        }

        if (conditions.length > 0) {
            query += ` WHERE ` + conditions.join(' AND ');
        }

        query += ` ORDER BY r.created_at DESC LIMIT 100`;
        const { rows } = await pool.query(query, values);
        return rows;
    }

    static async getCookRequestItems(requestId: string) {
        const pool = Database.getPool();
        const query = `
            SELECT ri.*, json_build_object('name', i.name, 'unit', i.unit, 'category', i.category, 'unit_cost', i.unit_cost) as ingredients
            FROM cook_request_items ri
            LEFT JOIN ingredients i ON ri.ingredient_id = i.id
            WHERE ri.request_id = $1
        `;
        const { rows } = await pool.query(query, [requestId]);
        return rows;
    }

    static async createCookRequestTransaction(data: any) {
        const { request, items } = data;
        const pool = Database.getPool();
        const client = await pool.connect();
        try {
            await client.query('BEGIN');

            const reqKeys = Object.keys(request);
            const reqParams = reqKeys.map((_, i) => `$${i + 1}`).join(',');
            const { rows } = await client.query(
                `INSERT INTO cook_requests (${reqKeys.join(',')}) VALUES (${reqParams}) RETURNING *`,
                Object.values(request)
            );
            const newReq = rows[0];

            if (items && items.length > 0) {
                for (const item of items) {
                    const itemData = { ...item, request_id: newReq.id };
                    const itemKeys = Object.keys(itemData);
                    const itemParams = itemKeys.map((_, i) => `$${i + 1}`).join(',');
                    await client.query(
                        `INSERT INTO cook_request_items (${itemKeys.join(',')}) VALUES (${itemParams})`,
                        Object.values(itemData)
                    );
                }
            }

            await client.query('COMMIT');
            return newReq;
        } catch (err) {
            await client.query('ROLLBACK');
            throw err;
        } finally {
            client.release();
        }
    }

    static async issueCookRequestTransaction(data: any) {
        const { requestId, campId, items, issuedBy, mealType, cookName } = data;
        const pool = Database.getPool();
        const client = await pool.connect();
        try {
            await client.query('BEGIN');

            const issuedLineItems: { ingredient_id: string; issued_qty: number; unit_cost: number }[] = [];

            for (const item of items) {
                const qty = Number(item.issued_qty) || 0;
                const { rows: reqItemRows } = await client.query(
                    `UPDATE cook_request_items
                     SET issued_qty = $1,
                         approved_qty = COALESCE(approved_qty, $1)
                     WHERE id = $2
                     RETURNING unit_cost`,
                    [qty, item.id]
                );

                if (qty > 0) {
                    const stockRes = await client.query(
                        `SELECT id, stock_out FROM catering_stock WHERE camp_id = $1 AND ingredient_id = $2`,
                        [campId, item.ingredient_id]
                    );
                    if (stockRes.rows.length > 0) {
                        const existing = stockRes.rows[0];
                        await client.query(
                            `UPDATE catering_stock SET stock_out = COALESCE(stock_out, 0) + $1, updated_at = NOW() WHERE id = $2`,
                            [qty, existing.id]
                        );
                    } else {
                        await client.query(
                            `INSERT INTO catering_stock (camp_id, ingredient_id, opening_stock, stock_in, stock_out, min_level)
                             VALUES ($1, $2, 0, 0, $3, 5)`,
                            [campId, item.ingredient_id, qty]
                        );
                    }

                    let unitCost = Number(reqItemRows[0]?.unit_cost) || 0;
                    if (!unitCost) {
                        const { rows: ingRows } = await client.query(
                            `SELECT unit_cost FROM ingredients WHERE id = $1`,
                            [item.ingredient_id]
                        );
                        unitCost = Number(ingRows[0]?.unit_cost) || 0;
                    }
                    issuedLineItems.push({ ingredient_id: item.ingredient_id, issued_qty: qty, unit_cost: unitCost });
                }
            }

            // Record catering_issues & catering_issue_items so Dashboard & Cost Reports stay in sync
            if (issuedLineItems.length > 0) {
                const totalCost = issuedLineItems.reduce((sum, li) => sum + li.issued_qty * li.unit_cost, 0);
                const { rows: reqMeta } = await client.query(
                    `SELECT meal_type FROM cook_requests WHERE id = $1`,
                    [requestId]
                );
                const resolvedMeal = mealType || reqMeta[0]?.meal_type || 'Daily';
                const { rows: issueRows } = await client.query(
                    `INSERT INTO catering_issues (camp_id, request_id, issue_date, meal_type, cook_name, issued_by, total_cost)
                     VALUES ($1, $2, CURRENT_DATE, $3, $4, $5, $6)
                     RETURNING id`,
                    [campId, requestId, resolvedMeal, cookName || 'Kitchen Staff', issuedBy || null, totalCost]
                );
                const issueId = issueRows[0].id;

                for (const li of issuedLineItems) {
                    await client.query(
                        `INSERT INTO catering_issue_items (issue_id, ingredient_id, issued_qty, unit_cost)
                         VALUES ($1, $2, $3, $4)`,
                        [issueId, li.ingredient_id, li.issued_qty, li.unit_cost]
                    );
                }
            }

            const { rows: allItems } = await client.query(
                `SELECT approved_qty, issued_qty, required_qty FROM cook_request_items WHERE request_id = $1`,
                [requestId]
            );

            const allFullyIssued = allItems.every(i => (Number(i.issued_qty) || 0) >= (Number(i.approved_qty) || Number(i.required_qty) || 0));
            const newStatus = allFullyIssued ? 'completed' : 'partially_issued';

            await client.query(
                `UPDATE cook_requests SET status = $1, issued_by = $2, issued_at = NOW() WHERE id = $3`,
                [newStatus, issuedBy || null, requestId]
            );

            const shortItems: any[] = [];
            for (const item of items) {
                const stockRes = await client.query(
                    `SELECT s.*, i.unit_cost FROM catering_stock s 
                     LEFT JOIN ingredients i ON s.ingredient_id = i.id 
                     WHERE s.camp_id = $1 AND s.ingredient_id = $2`,
                    [campId, item.ingredient_id]
                );
                if (stockRes.rows.length > 0) {
                    const stock = stockRes.rows[0];
                    const balance = (Number(stock.opening_stock) || 0) + (Number(stock.stock_in) || 0) - (Number(stock.stock_out) || 0);
                    const minLevel = Number(stock.min_level) || 0;
                    if (balance <= minLevel) {
                        const targetLevel = Math.max(minLevel, 5) * 2;
                        const required = Math.max(1, targetLevel - balance);
                        shortItems.push({
                            ingredient_id: item.ingredient_id,
                            required_qty: required,
                            ordered_qty: required,
                            unit_cost: Number(stock.unit_cost) || 0,
                            total_cost: required * (Number(stock.unit_cost) || 0)
                        });
                    }
                }
            }

            if (shortItems.length > 0) {
                const poNumber = `PO-${Date.now().toString(36).toUpperCase()}`;
                const totalAmount = shortItems.reduce((s, i) => s + i.total_cost, 0);
                const poRes = await client.query(
                    `INSERT INTO purchase_orders (camp_id, po_number, status, total_amount, created_by, notes) 
                     VALUES ($1, $2, 'draft', $3, $4, 'Auto-generated due to low stock after cook request dispatch') RETURNING id`,
                    [campId, poNumber, totalAmount, issuedBy || null]
                );
                const poId = poRes.rows[0].id;

                for (const poItem of shortItems) {
                    const poItemData = { ...poItem, po_id: poId };
                    const keys = Object.keys(poItemData);
                    const params = keys.map((_, i) => `$${i + 1}`).join(',');
                    await client.query(`INSERT INTO purchase_order_items (${keys.join(',')}) VALUES (${params})`, Object.values(poItemData));
                }
            }

            await client.query('COMMIT');
            return { status: newStatus, shortItemsCount: shortItems.length };
        } catch (err) {
            await client.query('ROLLBACK');
            throw err;
        } finally {
            client.release();
        }
    }
}

export default CookRequestsDatabase;
